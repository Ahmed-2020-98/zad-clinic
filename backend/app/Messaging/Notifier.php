<?php

namespace App\Messaging;

use App\Jobs\DeliverMessage;
use App\Messaging\Channels\Channel;
use App\Messaging\Channels\LogChannel;
use App\Messaging\Channels\RateLimited;
use App\Messaging\Channels\WawpChannel;
use App\Messaging\Channels\WhatsAppCloudChannel;
use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Message;
use App\Models\Patient;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Throwable;

/**
 * The single way the system messages a patient (M-13). `queue()` renders the text and stores it
 * in the outbox; `deliver()` sends it through the configured channel. Scheduled messages are
 * re-checked when they fall due (a reminder for a cancelled appointment is never sent).
 */
class Notifier
{
    public function __construct(private ?Channel $channel = null) {}

    public function channel(): Channel
    {
        return $this->channel ??= match (config('messaging.channel')) {
            'wawp' => new WawpChannel,
            'whatsapp' => new WhatsAppCloudChannel,
            default => new LogChannel,
        };
    }

    /**
     * @param  array<string, scalar|null>  $vars  kind-specific placeholders (see Templates::VARS)
     * @return Message|null null when the template is switched off
     */
    public function queue(
        string $kind,
        Patient $patient,
        ?int $branchId,
        CarbonInterface $sendAt,
        array $vars = [],
        ?Model $subject = null,
        ?string $dedupeKey = null,
        ?int $userId = null,
    ): ?Message {
        $template = Templates::get($kind);
        if (! $template['is_active']) {
            return null;
        }
        if ($dedupeKey && ($existing = Message::where('dedupe_key', $dedupeKey)->first())) {
            return $existing;
        }

        $vars = self::commonVars($patient, $branchId ? Branch::find($branchId) : null) + $vars;
        $to = self::whatsappNumber($patient->phone);
        $skip = $patient->messages_opt_out ? 'opted_out' : (! $to ? 'no_phone' : null);

        $message = Message::create([
            'patient_id' => $patient->id,
            'branch_id' => $branchId,
            'kind' => $kind,
            'to' => $to ?? '',
            'body' => Templates::render($template['body'], $vars),
            'vars' => $vars,
            'status' => $skip ? 'skipped' : 'scheduled',
            'error' => $skip,
            'send_at' => $sendAt,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->getKey(),
            'dedupe_key' => $dedupeKey,
            'created_by' => $userId,
        ]);

        if (! $skip && $sendAt->lte(now())) {
            DeliverMessage::dispatch($message->id)->afterCommit();
        }

        return $message;
    }

    /** Send one due message. Safe to call twice: only one caller wins the `sending` claim. */
    public function deliver(Message $message): Message
    {
        $claimed = Message::whereKey($message->id)->where('status', 'scheduled')->where('send_at', '<=', now())
            ->update(['status' => 'sending', 'updated_at' => now()]);
        if (! $claimed) {
            return $message->refresh();
        }
        $message->refresh();

        if ($reason = $this->staleReason($message)) {
            $message->update(['status' => 'cancelled', 'error' => $reason, 'dedupe_key' => null]);

            return $message;
        }

        try {
            $providerId = $this->channel()->send($message);
            $message->update([
                'status' => 'sent', 'sent_at' => now(), 'channel' => $this->channel()->name(),
                'provider_id' => $providerId, 'attempts' => $message->attempts + 1, 'error' => null,
            ]);
        } catch (RateLimited $e) {
            // The provider's rate limit or the number's warm-up cap, not a failure: wait and try again
            // without using an attempt. The reason stays on the Messages screen meanwhile.
            $message->update([
                'status' => 'scheduled',
                'send_at' => now()->addSeconds($e->retryAfter),
                'channel' => $this->channel()->name(),
                'error' => mb_substr($e->getMessage(), 0, 250),
            ]);
        } catch (Throwable $e) {
            $attempts = $message->attempts + 1;
            $message->update([
                'status' => $attempts >= Message::MAX_ATTEMPTS ? 'failed' : 'scheduled',
                'send_at' => now()->addMinutes(5 * $attempts),
                'channel' => $this->channel()->name(),
                'attempts' => $attempts,
                'error' => mb_substr($e->getMessage(), 0, 250),
            ]);
        }

        return $message;
    }

    /** Called every minute by the scheduler. */
    public function sendDue(?int $limit = null): int
    {
        // Wawp allows only a few messages a minute on a new number (ADR 0009).
        $limit ??= $this->channel()->name() === 'wawp' ? max(1, (int) config('messaging.wawp.per_minute')) : 200;

        // A worker that died mid-send leaves `sending` behind; put those back in the queue.
        Message::where('status', 'sending')->where('updated_at', '<', now()->subMinutes(10))->update(['status' => 'scheduled']);

        $due = Message::where('status', 'scheduled')->where('send_at', '<=', now())->orderBy('send_at')->limit($limit)->get();
        foreach ($due as $message) {
            $this->deliver($message);
        }

        return $due->count();
    }

    /** Cancel what is still waiting for a subject (an appointment that moved or was cancelled). */
    public static function cancelPending(Model $subject, array $kinds, string $reason): void
    {
        Message::where('subject_type', $subject->getMorphClass())->where('subject_id', $subject->getKey())
            ->whereIn('kind', $kinds)->where('status', 'scheduled')
            ->update(['status' => 'cancelled', 'error' => $reason, 'dedupe_key' => null, 'updated_at' => now()]);
    }

    /** Why a due message should no longer go out, or null. */
    private function staleReason(Message $message): ?string
    {
        if ($message->patient->messages_opt_out) {
            return 'opted_out';
        }

        if (in_array($message->kind, PatientMessages::APPOINTMENT_KINDS, true)) {
            $appointment = $message->subject;
            if (! $appointment instanceof Appointment || $appointment->status !== 'booked') {
                return 'appointment_changed';
            }
            if (($message->vars['starts_at'] ?? null) !== $appointment->starts_at->toIso8601String()) {
                return 'appointment_changed';
            }
            if ($message->kind !== 'booking_confirmation' && $appointment->starts_at->lte(now())) {
                return 'too_late';
            }
        }

        if ($message->kind === 'survey' && ! PatientMessages::treatmentFinished($message->patient)) {
            return 'treatment_continues';
        }

        return null;
    }

    /** Egyptian mobile 01xxxxxxxxx → 201xxxxxxxxx (the form WhatsApp expects). */
    public static function whatsappNumber(?string $phone): ?string
    {
        $digits = preg_replace('/\D/', '', (string) $phone);
        if ($digits === '') {
            return null;
        }
        if (str_starts_with($digits, '00')) {
            $digits = substr($digits, 2);
        }
        if (str_starts_with($digits, '01') && strlen($digits) === 11) {
            $digits = '2'.$digits;
        }

        return strlen($digits) >= 10 ? $digits : null;
    }

    private static function commonVars(Patient $patient, ?Branch $branch): array
    {
        return [
            'name' => explode(' ', trim($patient->full_name))[0],
            'file_number' => $patient->file_number,
            'branch' => $branch?->name_ar ?? '',
            'address' => $branch?->address ?? '',
            'branch_phone' => $branch?->phone ?? '',
            'maps_link' => $branch?->maps_url ?? '',
        ];
    }
}
