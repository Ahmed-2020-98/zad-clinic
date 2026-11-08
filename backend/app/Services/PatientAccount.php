<?php

namespace App\Services;

use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\TreatmentItem;

/**
 * Totals of a patient's account (M-07). One account per patient across both branches,
 * like the medical file (ADR 0007). All amounts in piasters.
 */
final class PatientAccount
{
    public function __construct(public readonly Patient $patient) {}

    /** @return array{charges:int,payments:int,discounts:int,refunds:int,balance:int,credit:int,planned:int} */
    public function summary(): array
    {
        $sums = LedgerEntry::query()->valid()->where('patient_id', $this->patient->id)
            ->selectRaw('type, SUM(amount) as total')->groupBy('type')->pluck('total', 'type');

        $charges = (int) ($sums['charge'] ?? 0);
        $payments = (int) ($sums['payment'] ?? 0);
        $discounts = (int) ($sums['discount'] ?? 0);
        $refunds = (int) ($sums['refund'] ?? 0);
        $balance = $charges - $payments - $discounts + $refunds;

        return [
            'charges' => $charges,
            'payments' => $payments,
            'discounts' => $discounts,
            'refunds' => $refunds,
            // > 0: the patient owes; < 0: the patient has credit (paid in advance).
            'balance' => $balance,
            'credit' => max(0, -$balance),
            'planned' => (int) TreatmentItem::query()->where('patient_id', $this->patient->id)->whereIn('status', ['diagnosed', 'planned'])->sum('price'),
        ];
    }

    public function credit(): int
    {
        return $this->summary()['credit'];
    }
}
