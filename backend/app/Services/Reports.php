<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Expense;
use App\Models\Installment;
use App\Models\InventoryItem;
use App\Models\LabCase;
use App\Models\LedgerEntry;
use App\Models\OrthoCase;
use App\Models\Patient;
use App\Models\StockMovement;
use App\Models\TreatmentItem;
use App\Models\User;
use App\Models\Visit;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Management reports for any period and one or both branches (M-16). Money in piasters.
 *
 * Revenue is counted when a procedure is completed (its charge); collections when cash comes in.
 * Per procedure: net = price − its discounts − its lab cost — the same equation as doctor pay (M-09).
 */
class Reports
{
    private Carbon $from;

    private Carbon $to;

    /** @param list<int> $branchIds */
    public function __construct(string $from, string $to, private array $branchIds)
    {
        $this->from = Carbon::parse($from)->startOfDay();
        $this->to = Carbon::parse($to)->endOfDay();
    }

    public function overview(bool $withProfit): array
    {
        $items = $this->completedItems();
        $summary = $this->summary($items);

        return [
            'period' => ['from' => $this->from->toDateString(), 'to' => $this->to->toDateString()],
            'summary' => $summary,
            'by_category' => $this->byCategory($items),
            'by_doctor' => $this->byDoctor($items),
            'top_procedures' => $this->topProcedures($items),
            'by_branch' => $this->byBranch($items),
            'installments_overdue' => $this->overdueInstallments(),
            'profit' => $withProfit ? $this->profit($items, $summary['expenses']) : null,
        ];
    }

    /** Completed procedures of the period with their discount and lab cost attached. */
    private function completedItems(): Collection
    {
        $items = TreatmentItem::query()
            ->whereIn('branch_id', $this->branchIds)
            ->where('status', 'completed')
            ->whereBetween('performed_at', [$this->from, $this->to])
            ->with('procedure:id,name_ar,name_en,category,is_implant')
            ->get(['id', 'branch_id', 'procedure_id', 'patient_id', 'price', 'performed_by', 'performed_at']);

        $ids = $items->pluck('id');
        $discounts = $ids->isEmpty() ? collect() : LedgerEntry::valid()->where('type', 'discount')->whereIn('treatment_item_id', $ids)
            ->selectRaw('treatment_item_id, SUM(amount) as total')->groupBy('treatment_item_id')->pluck('total', 'treatment_item_id');
        $labs = $ids->isEmpty() ? collect() : LabCase::whereIn('treatment_item_id', $ids)->where('status', '!=', 'cancelled')
            ->selectRaw('treatment_item_id, SUM(cost) as total')->groupBy('treatment_item_id')->pluck('total', 'treatment_item_id');

        return $items->map(function (TreatmentItem $item) use ($discounts, $labs) {
            $item->setAttribute('discount', (int) ($discounts[$item->id] ?? 0));
            $item->setAttribute('lab', (int) ($labs[$item->id] ?? 0));
            $item->setAttribute('net', $item->price - $item->discount - $item->lab);

            return $item;
        });
    }

    private function summary(Collection $items): array
    {
        $ledger = LedgerEntry::valid()->whereIn('branch_id', $this->branchIds)->whereBetween('created_at', [$this->from, $this->to])
            ->selectRaw('type, SUM(amount) as total')->groupBy('type')->pluck('total', 'type');
        $visits = Visit::whereIn('branch_id', $this->branchIds)->whereBetween('arrived_at', [$this->from, $this->to])->get(['id', 'arrived_at', 'started_at', 'patient_id']);
        $waits = $visits->filter(fn ($v) => $v->started_at)->map(fn ($v) => $v->arrived_at->diffInSeconds($v->started_at));
        $appointments = Appointment::whereIn('branch_id', $this->branchIds)->whereBetween('starts_at', [$this->from, $this->to])
            ->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');
        $due = (int) (($appointments['attended'] ?? 0) + ($appointments['no_show'] ?? 0));

        return [
            'revenue' => (int) $items->sum('price'),
            'discounts' => (int) $items->sum('discount'),
            'lab' => (int) $items->sum('lab'),
            'net' => (int) $items->sum('net'),
            'collections' => (int) (($ledger['payment'] ?? 0) - ($ledger['refund'] ?? 0)),
            'procedures' => $items->count(),
            'patients_treated' => $items->pluck('patient_id')->unique()->count(),
            // A patient file is shared by both branches, so new patients are counted once, centre-wide.
            'new_patients' => Patient::whereBetween('created_at', [$this->from, $this->to])->count(),
            'visits' => $visits->count(),
            'avg_wait_minutes' => $waits->isEmpty() ? null : (int) round($waits->avg() / 60),
            'appointments' => (int) $appointments->sum(),
            'no_show_rate' => $due ? intdiv((int) ($appointments['no_show'] ?? 0) * 10000, $due) : null,
            'new_ortho_cases' => OrthoCase::whereIn('branch_id', $this->branchIds)
                ->whereDate('started_on', '>=', $this->from->toDateString())->whereDate('started_on', '<=', $this->to->toDateString())->count(),
            'expenses' => (int) Expense::whereIn('branch_id', $this->branchIds)->whereNull('voided_at')
                ->whereDate('spent_on', '>=', $this->from->toDateString())->whereDate('spent_on', '<=', $this->to->toDateString())->sum('amount'),
        ];
    }

    /** By case type: implants are their own type even though their procedures sit in surgery or crowns. */
    private function byCategory(Collection $items): Collection
    {
        return $items->groupBy(fn ($i) => $i->procedure->is_implant ? 'implant' : $i->procedure->category)
            ->map(fn (Collection $g, string $category) => $this->totals($g) + ['category' => $category])
            ->sortByDesc('revenue')->values();
    }

    private function byDoctor(Collection $items): Collection
    {
        $doctors = User::whereIn('id', $items->pluck('performed_by')->unique())->pluck('name', 'id');

        return $items->groupBy('performed_by')
            ->map(fn (Collection $g, $doctorId) => $this->totals($g) + [
                'doctor' => ['id' => (int) $doctorId, 'name' => $doctors[$doctorId] ?? '—'],
                'patients' => $g->pluck('patient_id')->unique()->count(),
            ])
            ->sortByDesc('revenue')->values();
    }

    private function topProcedures(Collection $items): Collection
    {
        return $items->groupBy('procedure_id')
            ->map(fn (Collection $g) => $this->totals($g) + ['procedure' => $g->first()->procedure->only(['id', 'name_ar', 'name_en'])])
            ->sortByDesc('revenue')->take(10)->values();
    }

    private function byBranch(Collection $items): Collection
    {
        $collections = LedgerEntry::valid()->whereIn('branch_id', $this->branchIds)->whereBetween('created_at', [$this->from, $this->to])
            ->whereIn('type', ['payment', 'refund'])
            ->selectRaw("branch_id, SUM(CASE WHEN type = 'payment' THEN amount ELSE -amount END) as total")->groupBy('branch_id')->pluck('total', 'branch_id');

        return collect($this->branchIds)->map(fn (int $id) => $this->totals($items->where('branch_id', $id)) + [
            'branch_id' => $id,
            'collections' => (int) ($collections[$id] ?? 0),
        ])->values();
    }

    /** Overdue now, whatever the period: the reception list of who to chase. */
    private function overdueInstallments(): array
    {
        $rows = Installment::query()->whereNull('paid_at')->whereDate('due_on', '<', today()->toDateString())
            ->whereHas('plan', fn ($q) => $q->whereIn('branch_id', $this->branchIds)->where('status', 'active'));

        return ['count' => (clone $rows)->count(), 'amount' => (int) (clone $rows)->sum('amount')];
    }

    /**
     * Owner only. Centre profit = net revenue − doctors' pay − expenses − consumables used.
     * Doctor pay is worked out per month (M-09) and split between branches by where the doctor
     * earned their net revenue; a period that cuts a month counts that month's pay pro rata by day.
     */
    private function profit(Collection $items, int $expenses): array
    {
        $doctorPay = 0;
        $doctorIds = User::role('doctor')->pluck('id');
        for ($month = $this->from->copy()->startOfMonth(); $month->lte($this->to); $month->addMonth()) {
            $monthStart = $month->copy()->startOfMonth();
            $monthEnd = $month->copy()->endOfMonth();
            $overlap = $this->overlapDays($monthStart, $monthEnd) / $monthStart->daysInMonth;

            foreach ($doctorIds as $doctorId) {
                $doctor = User::find($doctorId);
                $earned = (new DoctorEarnings($doctor, $month->format('Y-m')))->report()['totals']['earned'];
                if (! $earned) {
                    continue;
                }
                $doctorPay += (int) round($earned * $overlap * $this->branchShare($doctor, $monthStart, $monthEnd));
            }
        }

        $consumables = (int) round(-1 * StockMovement::query()
            ->join('stores', 'stores.id', '=', 'stock_movements.store_id')
            ->join('stock_batches', 'stock_batches.id', '=', 'stock_movements.batch_id')
            ->whereIn('stores.branch_id', $this->branchIds)
            ->where('stock_movements.type', 'consumption')
            ->whereBetween('stock_movements.created_at', [$this->from, $this->to])
            // unit_cost is unsigned in MySQL and consumption qty is negative: multiply as signed.
            ->sum(DB::raw('stock_movements.qty * CAST(stock_batches.unit_cost AS SIGNED)')) / InventoryItem::SCALE);

        $net = (int) $items->sum('net');

        return [
            'net_revenue' => $net,
            'doctor_pay' => $doctorPay,
            'expenses' => $expenses,
            'consumables' => $consumables,
            'profit' => $net - $doctorPay - $expenses - $consumables,
        ];
    }

    /** The part of a doctor's month that belongs to the branches in this report. */
    private function branchShare(User $doctor, Carbon $start, Carbon $end): float
    {
        $items = TreatmentItem::where('performed_by', $doctor->id)->where('status', 'completed')
            ->whereBetween('performed_at', [$start, $end])->get(['id', 'branch_id', 'price']);
        $ids = $items->pluck('id');
        $less = $ids->isEmpty() ? collect() : LedgerEntry::valid()->where('type', 'discount')->whereIn('treatment_item_id', $ids)
            ->selectRaw('treatment_item_id, SUM(amount) as total')->groupBy('treatment_item_id')->pluck('total', 'treatment_item_id');
        $labs = $ids->isEmpty() ? collect() : LabCase::whereIn('treatment_item_id', $ids)->where('status', '!=', 'cancelled')
            ->selectRaw('treatment_item_id, SUM(cost) as total')->groupBy('treatment_item_id')->pluck('total', 'treatment_item_id');
        $byBranch = $items->groupBy('branch_id')->map(fn ($g) => max(0, $g->sum(fn ($i) => $i->price - ($less[$i->id] ?? 0) - ($labs[$i->id] ?? 0))));
        $total = $byBranch->sum();
        if ($total > 0) {
            return $byBranch->only($this->branchIds)->sum() / $total;
        }
        // No cases (a salaried month): split evenly across the branches the doctor works in.
        $branches = $doctor->branches()->pluck('branches.id');

        return $branches->isEmpty() ? 0 : $branches->intersect($this->branchIds)->count() / $branches->count();
    }

    private function overlapDays(Carbon $start, Carbon $end): int
    {
        $a = $start->max($this->from->copy()->startOfDay());
        $b = $end->min($this->to->copy()->endOfDay());

        return $a->gt($b) ? 0 : (int) $a->copy()->startOfDay()->diffInDays($b->copy()->startOfDay()) + 1;
    }

    private function totals(Collection $items): array
    {
        return [
            'cases' => $items->count(),
            'revenue' => (int) $items->sum('price'),
            'discounts' => (int) $items->sum('discount'),
            'lab' => (int) $items->sum('lab'),
            'net' => (int) $items->sum('net'),
        ];
    }
}
