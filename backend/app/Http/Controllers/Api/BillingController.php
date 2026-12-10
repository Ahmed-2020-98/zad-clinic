<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Services\PatientAccount;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** M-07: patient account, collection, discounts, refunds and the branch cash box. */
class BillingController extends Controller
{
    private const WITH = ['creator:id,name', 'voider:id,name', 'branch:id,name_ar,name_en', 'treatmentItem:id,tooth,procedure_id', 'treatmentItem.procedure:id,name_ar,name_en'];

    /** Every entry with a running balance (oldest first) and the totals. */
    public function ledger(Patient $patient): array
    {
        $running = 0;
        $entries = LedgerEntry::with(self::WITH)->where('patient_id', $patient->id)->orderBy('created_at')->orderBy('id')->get()
            ->map(function (LedgerEntry $e) use (&$running) {
                if (! $e->voided_at) {
                    $running += $e->signedAmount();
                }

                return $e->setAttribute('running_balance', $running);
            });

        return ['entries' => $entries, 'account' => (new PatientAccount($patient))->summary()];
    }

    public function payment(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:100', 'max:100000000'],
            'method' => ['required', Rule::in(LedgerEntry::METHODS)],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        return $this->record($request, $patient, ['type' => 'payment'] + $data);
    }

    /** A discount can only reduce what the patient owes or will owe for planned work. */
    public function discount(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:100'],
            'notes' => ['required', 'string', 'min:3', 'max:255'],
            'treatment_item_id' => ['nullable', Rule::exists('treatment_items', 'id')->where('patient_id', $patient->id)],
        ]);

        return DB::transaction(function () use ($request, $patient, $data) {
            Patient::whereKey($patient->id)->lockForUpdate()->first();
            $account = (new PatientAccount($patient))->summary();
            $room = max(0, $account['balance']) + $account['planned'];
            if ($data['amount'] > $room) {
                throw ValidationException::withMessages(['amount' => __('The discount is larger than what the patient owes and has planned.')]);
            }

            return $this->record($request, $patient, ['type' => 'discount'] + $data);
        });
    }

    /** Returns unused credit to the patient. */
    public function refund(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:100'],
            'method' => ['required', Rule::in(LedgerEntry::METHODS)],
            'notes' => ['required', 'string', 'min:3', 'max:255'],
        ]);

        return DB::transaction(function () use ($request, $patient, $data) {
            Patient::whereKey($patient->id)->lockForUpdate()->first();
            if ($data['amount'] > (new PatientAccount($patient))->credit()) {
                throw ValidationException::withMessages(['amount' => __('The refund is larger than the patient\'s credit.')]);
            }

            return $this->record($request, $patient, ['type' => 'refund'] + $data);
        });
    }

    /** Cancels a mistaken payment, discount or refund. Charges are never voided here: they belong to completed work. */
    public function void(Request $request, LedgerEntry $entry): LedgerEntry
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:255']]);
        abort_if($entry->type === 'charge', 422, __('A charge for completed work cannot be voided.'));
        abort_if($entry->voided_at !== null, 422, __('This entry is already voided.'));

        $entry->update(['voided_at' => now(), 'voided_by' => $request->user()->id, 'void_reason' => $data['reason']]);

        return $entry->load(self::WITH);
    }

    public function show(LedgerEntry $entry): array
    {
        return [
            'entry' => $entry->load(self::WITH),
            'patient' => $entry->patient()->first(['id', 'file_number', 'full_name', 'phone']),
            'account' => (new PatientAccount($entry->patient))->summary(),
        ];
    }

    /** Daily cash box of the current branch: money in and out by method and by employee. */
    public function cashbox(Request $request): array
    {
        $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);
        $day = Carbon::parse($request->query('date', today()->toDateString()));

        $entries = LedgerEntry::with(['creator:id,name', 'patient:id,file_number,full_name'])
            ->inBranch($request->attributes->get('branch_id'))
            ->exceptCarriedBalances()
            ->whereIn('type', ['payment', 'refund'])
            ->whereDate('created_at', $day)
            ->orderBy('created_at')
            ->get();

        $valid = $entries->whereNull('voided_at');
        $net = fn ($list) => $list->sum(fn ($e) => $e->type === 'payment' ? $e->amount : -$e->amount);

        return [
            'date' => $day->toDateString(),
            'entries' => $entries->values(),
            'by_method' => collect(LedgerEntry::METHODS)->mapWithKeys(fn ($m) => [$m => $net($valid->where('method', $m))]),
            'by_user' => $valid->groupBy('created_by')->map(fn ($list) => ['name' => $list->first()->creator->name, 'total' => $net($list)])->values(),
            'payments' => $valid->where('type', 'payment')->sum('amount'),
            'refunds' => $valid->where('type', 'refund')->sum('amount'),
            'net' => $net($valid),
        ];
    }

    private function record(Request $request, Patient $patient, array $data): JsonResponse
    {
        $entry = LedgerEntry::create($data + [
            'patient_id' => $patient->id,
            'branch_id' => $request->attributes->get('branch_id'),
            'created_by' => $request->user()->id,
        ]);

        return response()->json(['entry' => $entry->load(self::WITH), 'account' => (new PatientAccount($patient))->summary()], 201);
    }
}
