<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\DeliverMessage;
use App\Messaging\Channels\WawpChannel;
use App\Messaging\Templates;
use App\Models\Message;
use App\Models\MessageTemplate;
use App\Models\Patient;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** M-13: the message log of the branch, a patient's messages, and the editable texts. */
class MessageController extends Controller
{
    private const WITH = ['patient:id,file_number,full_name,phone', 'creator:id,name'];

    public function index(Request $request)
    {
        $data = $request->validate([
            'status' => ['nullable', Rule::in(Message::STATUSES)],
            'kind' => ['nullable', 'string', 'max:60'],
            'date' => ['nullable', 'date'],
            'q' => ['nullable', 'string', 'max:100'],
        ]);
        $branchId = $request->attributes->get('branch_id');

        $page = Message::query()->where('branch_id', $branchId)
            ->when($data['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($data['kind'] ?? null, fn ($q, $v) => $q->where('kind', 'like', "{$v}%"))
            ->when($data['date'] ?? null, fn ($q, $v) => $q->whereDate('send_at', $v))
            ->when($data['q'] ?? null, fn ($q, $v) => $q->whereHas('patient', fn ($p) => $p->search($v)))
            ->with(self::WITH)
            // What is waiting comes first, soonest at the top; then the history, newest first.
            ->orderByRaw("case when status = 'scheduled' then 0 else 1 end")
            ->orderByRaw("case when status = 'scheduled' then send_at end asc")
            ->orderByDesc('send_at')->orderByDesc('id')
            ->paginate(50);

        $counts = Message::where('branch_id', $branchId)->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');

        return [
            'data' => $page->items(),
            'meta' => ['total' => $page->total(), 'last_page' => $page->lastPage()],
            'counts' => $counts,
            // Whether messages really reach patients: "log" keeps them here only; with "wawp" the
            // session says if the center's number is linked (WORKING).
            'whatsapp' => ['channel' => (string) config('messaging.channel'), 'session' => WawpChannel::cachedStatus()],
        ];
    }

    public function patient(Patient $patient)
    {
        return Message::where('patient_id', $patient->id)->with(self::WITH)->orderByDesc('send_at')->orderByDesc('id')->limit(200)->get();
    }

    /** Send a failed or waiting message again, now. */
    public function retry(Request $request, Message $message): Message
    {
        $this->ensureInBranch($request, $message);
        abort_unless(in_array($message->status, ['failed', 'scheduled'], true), 422, __('This message cannot be sent again.'));
        $message->update(['status' => 'scheduled', 'send_at' => now(), 'attempts' => 0, 'error' => null]);
        DeliverMessage::dispatch($message->id);

        return $message->refresh()->load(self::WITH);
    }

    public function cancel(Request $request, Message $message): Message
    {
        $this->ensureInBranch($request, $message);
        abort_unless($message->status === 'scheduled', 422, __('Only a waiting message can be cancelled.'));
        $message->update(['status' => 'cancelled', 'error' => 'cancelled_by_staff', 'dedupe_key' => null]);
        activity('messages')->performedOn($message)->causedBy($request->user())->log('message_cancelled');

        return $message->load(self::WITH);
    }

    public function templates(): array
    {
        return Templates::all();
    }

    public function updateTemplate(Request $request, string $key): array
    {
        abort_unless(Templates::exists($key), 404);
        $data = $request->validate([
            'body' => ['sometimes', 'string', 'min:5', 'max:1000'],
            'is_active' => ['sometimes', 'boolean'],
            'reset' => ['sometimes', 'boolean'],
        ]);

        if ($request->boolean('reset')) {
            MessageTemplate::where('key', $key)->first()?->delete();
        } else {
            $current = Templates::get($key);
            MessageTemplate::updateOrCreate(['key' => $key], [
                'body' => $data['body'] ?? $current['body'],
                'is_active' => $data['is_active'] ?? $current['is_active'],
                'updated_by' => $request->user()->id,
            ]);
        }

        return Templates::get($key);
    }

    private function ensureInBranch(Request $request, Message $message): void
    {
        abort_unless((int) $message->branch_id === $request->attributes->get('branch_id'), 404);
    }
}
