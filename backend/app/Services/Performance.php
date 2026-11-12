<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\Task;
use App\Models\TreatmentItem;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Employee performance for a period (M-14): how the person handled their tasks, plus the work
 * the system already records under their name (bookings, collections, procedures).
 */
class Performance
{
    public function __construct(private int $branchId, private Carbon $from, private Carbon $to) {}

    public function tasks(User $user): array
    {
        $tasks = Task::query()->inBranch($this->branchId)->where('assignee_id', $user->id)
            ->where('status', '!=', 'cancelled')
            ->whereDate('due_on', '>=', $this->from->toDateString())->whereDate('due_on', '<=', $this->to->toDateString())
            ->get(['id', 'status', 'due_on', 'done_at']);

        $done = $tasks->where('status', 'done');
        $onTime = $done->filter(fn (Task $t) => $t->done_at->toDateString() <= $t->due_on->toDateString())->count();
        $overdue = $tasks->filter(fn (Task $t) => $t->overdue)->count();
        $total = $tasks->count();

        return [
            'total' => $total,
            'done' => $done->count(),
            'done_on_time' => $onTime,
            'done_late' => $done->count() - $onTime,
            'open' => $total - $done->count(),
            'overdue' => $overdue,
            // Basis points like every other percentage in the API (ADR 0005).
            'completion_rate' => $total ? intdiv($done->count() * 10000, $total) : null,
            'on_time_rate' => $total ? intdiv($onTime * 10000, $total) : null,
        ];
    }

    public function work(User $user): array
    {
        $range = [$this->from->copy()->startOfDay(), $this->to->copy()->endOfDay()];
        $payments = LedgerEntry::query()->valid()->where('type', 'payment')->where('branch_id', $this->branchId)
            ->where('created_by', $user->id)->whereNull('legacy_id')->whereBetween('created_at', $range);

        return [
            // Rows imported from Dentalore are recorded under the importer but are nobody's work here.
            'patients_registered' => Patient::where('created_by', $user->id)->whereNull('legacy_id')->whereBetween('created_at', $range)->count(),
            'appointments_booked' => Appointment::inBranch($this->branchId)->where('created_by', $user->id)->whereBetween('created_at', $range)->count(),
            'payments_count' => (clone $payments)->count(),
            'payments_total' => (int) (clone $payments)->sum('amount'),
            'procedures_done' => TreatmentItem::inBranch($this->branchId)->where('status', 'completed')->where('performed_by', $user->id)->whereBetween('performed_at', $range)->count(),
        ];
    }

    public function report(User $user): array
    {
        return ['tasks' => $this->tasks($user), 'work' => $this->work($user)];
    }
}
