<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FollowUpCall;
use App\Models\Installment;
use App\Models\Patient;
use App\Services\FollowUps;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Leakage alerts of the branch: ortho, implant and overdue installments (spec P6). */
class FollowUpController extends Controller
{
    public function index(Request $request): array
    {
        return (new FollowUps($request->attributes->get('branch_id')))->all();
    }

    public function count(Request $request): array
    {
        return ['total' => (new FollowUps($request->attributes->get('branch_id')))->count()];
    }

    /** Log a call attempt. It shows on the alert but does not clear it. */
    public function call(Request $request): JsonResponse
    {
        $data = $request->validate([
            'patient_id' => ['required', 'exists:patients,id'],
            'kind' => ['required', Rule::in(FollowUpCall::KINDS)],
            'outcome' => ['required', Rule::in(FollowUpCall::OUTCOMES)],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
        $call = FollowUpCall::create($data + ['branch_id' => $request->attributes->get('branch_id'), 'created_by' => $request->user()->id]);

        return response()->json($call->load('creator:id,name'), 201);
    }

    /** Send the patient the matching reminder message. */
    public function remind(Request $request): JsonResponse
    {
        $data = $request->validate([
            'patient_id' => ['required', 'exists:patients,id'],
            'kind' => ['required', Rule::in(FollowUpCall::KINDS)],
        ]);
        $branchId = $request->attributes->get('branch_id');
        $patient = Patient::findOrFail($data['patient_id']);
        $alert = (new FollowUps($branchId))->{$data['kind'] === 'installment' ? 'installments' : $data['kind']}()
            ->firstWhere('patient_id', $patient->id);
        if (! $alert) {
            throw ValidationException::withMessages(['patient_id' => __('This patient has no open alert of this kind.')]);
        }

        [$kind, $vars] = match ($data['kind']) {
            'ortho' => ['followup_ortho', ['days' => $alert['days_since_contact']]],
            'implant' => ['followup_implant', ['days' => $alert['days_since_contact']]],
            'installment' => ['installment_overdue', [
                'amount' => number_format($alert['overdue_amount'] / 100, 2).' ج.م',
                'due_date' => Installment::query()->whereHas('plan', fn ($q) => $q->whereKey($alert['subject_id']))
                    ->whereNull('paid_at')->orderBy('due_on')->value('due_on')?->format('Y/m/d') ?? $alert['oldest_due_on'],
            ]],
        };

        $message = $this->patientMessages($request)->followUp($kind, $patient, $branchId, $vars);
        abort_unless($message, 422, __('This message is switched off in settings.'));

        return response()->json($message->refresh(), 201);
    }
}
