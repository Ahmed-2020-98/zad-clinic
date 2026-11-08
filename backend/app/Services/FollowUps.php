<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\FollowUpCall;
use App\Models\Installment;
use App\Models\OrthoCase;
use App\Models\OrthoRecord;
use App\Models\Patient;
use App\Models\TreatmentItem;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Leakage alerts (spec critical path 4). Computed live, so an alert stays until its cause is
 * gone: an appointment is booked (ortho, implant) or the installment is collected.
 *  - ortho: active case, nothing booked, 30+ days since the last stage record or attended visit
 *  - implant: implant work still open in the plan, nothing booked, 30+ days since the last visit
 *  - installment: an unpaid installment of an active plan past its due date
 */
class FollowUps
{
    public const DAYS = OrthoCase::LEAKAGE_DAYS;

    public function __construct(private int $branchId) {}

    public function all(): array
    {
        $ortho = $this->ortho();
        $implant = $this->implant();
        $installments = $this->installments();

        return [
            'ortho' => $ortho,
            'implant' => $implant,
            'installments' => $installments,
            'total' => $ortho->count() + $implant->count() + $installments->count(),
        ];
    }

    public function count(): int
    {
        return $this->all()['total'];
    }

    public function ortho(): Collection
    {
        $cases = OrthoCase::query()->inBranch($this->branchId)->where('status', 'active')
            ->with('doctor:id,name')->get();
        if ($cases->isEmpty()) {
            return collect();
        }
        $patientIds = $cases->pluck('patient_id')->unique();
        $lastRecord = OrthoRecord::whereIn('ortho_case_id', $cases->pluck('id'))
            ->groupBy('ortho_case_id')->selectRaw('ortho_case_id, max(recorded_on) as d')->pluck('d', 'ortho_case_id');
        $lastVisit = $this->lastAttended($patientIds);
        $booked = $this->bookedPatients($patientIds);

        $rows = $cases->reject(fn ($c) => $booked->contains($c->patient_id))->map(function (OrthoCase $c) use ($lastRecord, $lastVisit) {
            $last = $this->latest([$lastRecord[$c->id] ?? null, $lastVisit[$c->patient_id] ?? null, $c->started_on]);

            return ['subject_id' => $c->id, 'patient_id' => $c->patient_id, 'doctor' => $c->doctor?->name, 'appliance' => $c->appliance, 'last_contact_on' => $last];
        });

        return $this->finish($rows, 'ortho');
    }

    public function implant(): Collection
    {
        $items = TreatmentItem::query()->inBranch($this->branchId)->whereIn('status', ['diagnosed', 'planned'])
            ->whereHas('procedure', fn ($q) => $q->where('is_implant', true))
            ->with('procedure:id,name_ar')->get();
        if ($items->isEmpty()) {
            return collect();
        }
        $patientIds = $items->pluck('patient_id')->unique();
        $lastVisit = $this->lastAttended($patientIds);
        $booked = $this->bookedPatients($patientIds);

        $rows = $items->groupBy('patient_id')->reject(fn ($g, $patientId) => $booked->contains($patientId))->map(function (Collection $group, $patientId) use ($lastVisit) {
            $last = $this->latest([$lastVisit[$patientId] ?? null, $group->max('diagnosed_at')]);

            return [
                'subject_id' => $group->first()->id,
                'patient_id' => (int) $patientId,
                'open_items' => $group->map(fn ($i) => $i->procedure->name_ar.($i->tooth ? " ({$i->tooth})" : ''))->values(),
                'last_contact_on' => $last,
            ];
        })->values();

        return $this->finish($rows, 'implant');
    }

    public function installments(): Collection
    {
        $due = Installment::query()->whereNull('paid_at')->where('due_on', '<', today())
            ->whereHas('plan', fn ($q) => $q->inBranch($this->branchId)->where('status', 'active'))
            ->with('plan:id,patient_id')->orderBy('due_on')->get();

        $rows = $due->groupBy(fn ($i) => $i->plan->id)->map(fn (Collection $group) => [
            'subject_id' => $group->first()->plan->id,
            'patient_id' => $group->first()->plan->patient_id,
            'overdue_count' => $group->count(),
            'overdue_amount' => (int) $group->sum('amount'),
            'oldest_due_on' => $group->first()->due_on->toDateString(),
            'days_overdue' => (int) $group->first()->due_on->diffInDays(today()),
        ])->values();

        return $this->attach($rows, 'installment')->sortByDesc('days_overdue')->values();
    }

    /** Keep the ones past the limit, add patient and last call, oldest contact first. */
    private function finish(Collection $rows, string $kind): Collection
    {
        $rows = $rows->map(fn ($r) => $r + ['days_since_contact' => (int) Carbon::parse($r['last_contact_on'])->diffInDays(today())])
            ->filter(fn ($r) => $r['days_since_contact'] >= self::DAYS)->values();

        return $this->attach($rows, $kind)->sortByDesc('days_since_contact')->values();
    }

    private function attach(Collection $rows, string $kind): Collection
    {
        if ($rows->isEmpty()) {
            return $rows;
        }
        $ids = $rows->pluck('patient_id')->unique();
        $patients = Patient::whereIn('id', $ids)->get(['id', 'file_number', 'full_name', 'phone'])->keyBy('id');
        $calls = FollowUpCall::whereIn('patient_id', $ids)->where('kind', $kind)->with('creator:id,name')
            ->latest('id')->get()->unique('patient_id')->keyBy('patient_id');

        return $rows->map(fn ($r) => $r + [
            'kind' => $kind,
            'patient' => $patients[$r['patient_id']] ?? null,
            'last_call' => $calls[$r['patient_id']] ?? null,
        ]);
    }

    /** @return Collection<int, string> patient id → last attended appointment */
    private function lastAttended(Collection $patientIds): Collection
    {
        return Appointment::whereIn('patient_id', $patientIds)->where('status', 'attended')
            ->groupBy('patient_id')->selectRaw('patient_id, max(starts_at) as d')->pluck('d', 'patient_id');
    }

    /** Patients with something booked from now on, in any branch. */
    private function bookedPatients(Collection $patientIds): Collection
    {
        return Appointment::whereIn('patient_id', $patientIds)->where('status', 'booked')->where('starts_at', '>=', now())
            ->distinct()->pluck('patient_id');
    }

    private function latest(array $dates): string
    {
        return collect($dates)->filter()->map(fn ($d) => Carbon::parse($d))->max()->toDateString();
    }
}
