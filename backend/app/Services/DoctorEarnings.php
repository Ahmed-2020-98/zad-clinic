<?php

namespace App\Services;

use App\Models\DoctorCompensation;
use App\Models\DoctorPayout;
use App\Models\LabCase;
use App\Models\LedgerEntry;
use App\Models\TreatmentItem;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Doctor earnings for one month (M-09).
 *
 * Per completed procedure: net = price − discounts tied to it − lab cost.
 * Proposal example: crown 1000 − lab 200 = 800 × 20% = 160 doctor, 640 center.
 * The scheme in force is the latest one whose effective_from is on or before the month's last day.
 */
final class DoctorEarnings
{
    public function __construct(private readonly User $doctor, private readonly string $month) {}

    public function compensation(): ?DoctorCompensation
    {
        return DoctorCompensation::with('rates')
            ->where('user_id', $this->doctor->id)
            ->whereDate('effective_from', '<=', $this->end())
            ->latest('effective_from')
            ->first();
    }

    public function start(): Carbon
    {
        return Carbon::createFromFormat('Y-m-d', "{$this->month}-01")->startOfDay();
    }

    public function end(): Carbon
    {
        return $this->start()->endOfMonth();
    }

    /** @return array<string, mixed> */
    public function report(): array
    {
        $comp = $this->compensation();
        $items = TreatmentItem::with(['procedure:id,name_ar,name_en', 'patient:id,file_number,full_name'])
            ->where('performed_by', $this->doctor->id)
            ->where('status', 'completed')
            ->whereBetween('performed_at', [$this->start(), $this->end()])
            ->orderBy('performed_at')
            ->get();

        $ids = $items->pluck('id');
        $labs = LabCase::whereIn('treatment_item_id', $ids)->where('status', '!=', 'cancelled')->selectRaw('treatment_item_id, SUM(cost) as total')->groupBy('treatment_item_id')->pluck('total', 'treatment_item_id');
        $discounts = LedgerEntry::valid()->where('type', 'discount')->whereIn('treatment_item_id', $ids)->selectRaw('treatment_item_id, SUM(amount) as total')->groupBy('treatment_item_id')->pluck('total', 'treatment_item_id');
        $rates = $comp?->rates->pluck('amount', 'procedure_id') ?? collect();

        $missingRates = [];
        $rows = $items->map(function (TreatmentItem $item) use ($comp, $labs, $discounts, $rates, &$missingRates) {
            $lab = (int) ($labs[$item->id] ?? 0);
            $discount = (int) ($discounts[$item->id] ?? 0);
            $net = $item->price - $discount - $lab;

            $share = match ($comp?->scheme) {
                'percentage' => intdiv(max(0, $net) * $comp->percentage, 10000),
                'per_piece' => (int) ($rates[$item->procedure_id] ?? 0),
                default => 0, // salary schemes are paid per month, not per case
            };
            if ($comp?->scheme === 'per_piece' && ! isset($rates[$item->procedure_id])) {
                $missingRates[$item->procedure_id] = $item->procedure->name_ar;
            }

            return [
                'id' => $item->id,
                'performed_at' => $item->performed_at,
                'patient' => $item->patient,
                'procedure' => $item->procedure,
                'tooth' => $item->tooth,
                'price' => $item->price,
                'discount' => $discount,
                'lab' => $lab,
                'net' => $net,
                'doctor_share' => $share,
                'center_share' => $net - $share,
            ];
        });

        $net = $rows->sum('net');
        $perCase = $rows->sum('doctor_share');
        [$salary, $bonus] = match ($comp?->scheme) {
            'salary' => [$comp->salary, 0],
            'salary_target' => [$comp->salary, intdiv(max(0, $net - $comp->target) * $comp->bonus_percentage, 10000)],
            default => [0, 0],
        };
        $earned = $perCase + $salary + $bonus;
        $paid = (int) DoctorPayout::where('user_id', $this->doctor->id)->where('month', $this->month)->sum('amount');

        return [
            'doctor' => $this->doctor->only(['id', 'name']),
            'month' => $this->month,
            'compensation' => $comp,
            'rows' => $rows->values(),
            'totals' => [
                'cases' => $rows->count(),
                'revenue' => $rows->sum('price'),
                'discounts' => $rows->sum('discount'),
                'lab' => $rows->sum('lab'),
                'net' => $net,
                'per_case' => $perCase,
                'salary' => $salary,
                'bonus' => $bonus,
                'earned' => $earned,
                'paid' => $paid,
                'remaining' => $earned - $paid,
                'center_profit' => $net - $earned,
            ],
            'missing_rates' => array_values($missingRates),
            'payouts' => DoctorPayout::with('creator:id,name')->where('user_id', $this->doctor->id)->where('month', $this->month)->latest()->get(),
        ];
    }
}
