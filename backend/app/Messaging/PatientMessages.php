<?php

namespace App\Messaging;

use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Message;
use App\Models\OrthoCase;
use App\Models\Patient;
use App\Models\TreatmentItem;
use App\Models\Visit;
use Illuminate\Support\Carbon;

/**
 * When the clinic writes to a patient (spec M-13). Controllers call these after the change is
 * saved; data imports (Dentalore, seeders) do not, so they never message anyone.
 */
class PatientMessages
{
    public const APPOINTMENT_KINDS = ['booking_confirmation', 'reminder_24h', 'reminder_2h'];

    public function __construct(private Notifier $notifier, private ?int $userId = null) {}

    /** Booked, moved, cancelled or checked in: re-plan the confirmation and the two reminders. */
    public function appointmentSaved(Appointment $appointment): void
    {
        Notifier::cancelPending($appointment, ['reminder_24h', 'reminder_2h'], 'appointment_changed');
        if ($appointment->status !== 'booked' || $appointment->starts_at->lte(now())) {
            return;
        }

        $appointment->loadMissing(['patient', 'doctor']);
        $starts = $appointment->starts_at;
        $vars = [
            'date' => $starts->copy()->locale('ar')->translatedFormat('l j F'),
            'time' => $starts->copy()->locale('ar')->translatedFormat('g:i A'),
            'doctor' => 'د. '.preg_replace('/^د\.?\s*/u', '', $appointment->doctor->name),
            'starts_at' => $starts->toIso8601String(),
        ];
        $key = fn (string $kind) => "{$kind}:{$appointment->id}:{$starts->timestamp}";

        $this->send('booking_confirmation', $appointment->patient, $appointment->branch_id, now(), $vars, $appointment, $key('booking_confirmation'));
        foreach (['reminder_24h' => 24, 'reminder_2h' => 2] as $kind => $hours) {
            $at = $starts->copy()->subHours($hours);
            if ($at->isFuture()) {
                $this->send($kind, $appointment->patient, $appointment->branch_id, $at, $vars, $appointment, $key($kind));
            }
        }
    }

    public function patientRegistered(Patient $patient, ?int $branchId): void
    {
        $this->send('welcome', $patient, $branchId, now(), [], $patient, "welcome:{$patient->id}");
    }

    /** Post-procedure instructions, for the procedure types that have a text. */
    public function procedureCompleted(TreatmentItem $item, ?int $branchId): void
    {
        $item->loadMissing(['procedure', 'patient']);
        $kind = $item->procedure->is_implant ? 'aftercare.implant' : 'aftercare.'.$item->procedure->category;
        if (! Templates::exists($kind)) {
            return;
        }
        // One text per visit and type, however many teeth were done.
        $scope = $item->visit_id ? "visit{$item->visit_id}" : "item{$item->id}";
        $this->send($kind, $item->patient, $branchId, now(), ['procedure' => $item->procedure->name_ar], $item, "{$kind}:{$scope}");
    }

    /** First closed visit → Google Maps review; last visit of the treatment → survey. */
    public function visitClosed(Visit $visit): void
    {
        if (! in_array($visit->status, ['completed', 'needs_follow_up'], true)) {
            return;
        }
        $visit->loadMissing('patient');
        $closed = Visit::where('patient_id', $visit->patient_id)->whereIn('status', ['completed', 'needs_follow_up'])->count();

        if ($closed === 1) {
            $branch = Branch::find($visit->branch_id);
            $link = $branch?->review_url ?: $branch?->maps_url;
            if ($link) {
                $this->send('review_request', $visit->patient, $visit->branch_id, now()->addHours(2), ['review_link' => $link], $visit, "review_request:{$visit->patient_id}");
            }

            return;
        }

        if ($visit->status === 'completed' && self::treatmentFinished($visit->patient)) {
            $this->send('survey', $visit->patient, $visit->branch_id, today()->addDay()->setTime(12, 0), [], $visit, "survey:{$visit->id}");
        }
    }

    /** A nudge reception sends from a leakage alert; at most one per kind and patient a day. */
    public function followUp(string $kind, Patient $patient, int $branchId, array $vars = []): ?Message
    {
        return $this->send($kind, $patient, $branchId, now(), $vars, $patient, "{$kind}:{$patient->id}:".today()->toDateString());
    }

    /** Nothing left to do: no open plan item, nothing booked, no active ortho. */
    public static function treatmentFinished(Patient $patient): bool
    {
        return ! TreatmentItem::where('patient_id', $patient->id)->whereIn('status', ['diagnosed', 'planned'])->exists()
            && ! Appointment::where('patient_id', $patient->id)->where('status', 'booked')->where('starts_at', '>', now())->exists()
            && ! OrthoCase::where('patient_id', $patient->id)->where('status', 'active')->exists();
    }

    private function send(string $kind, Patient $patient, ?int $branchId, Carbon $at, array $vars, $subject, string $key): ?Message
    {
        return $this->notifier->queue($kind, $patient, $branchId, $at, $vars, $subject, $key, $this->userId);
    }
}
