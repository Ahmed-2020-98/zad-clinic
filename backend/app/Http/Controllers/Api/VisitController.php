<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Visit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

/** M-02: the visit cycle arrived → in_progress → checked_out → completed / needs_follow_up. */
class VisitController extends Controller
{
    /** Visits of a day in the current branch; doctors poll this with mine=1 for their queue. */
    public function index(Request $request)
    {
        $request->validate([
            'date' => ['nullable', 'date'],
            'status' => ['nullable', 'string'],
            'mine' => ['nullable', 'boolean'],
            'patient_id' => ['nullable', 'integer'],
        ]);

        $query = Visit::query()->inBranch($request->attributes->get('branch_id'));

        if ($request->query('patient_id')) {
            $query->where('patient_id', $request->query('patient_id'));
        } else {
            $query->whereDate('arrived_at', Carbon::parse($request->query('date', today()->toDateString())));
        }

        return $query
            ->when($request->boolean('mine'), fn ($q) => $q->where('doctor_id', $request->user()->id))
            ->when($request->query('status'), fn ($q, $v) => $q->whereIn('status', explode(',', $v)))
            ->with(['patient:id,file_number,full_name,phone,allergies', 'doctor:id,name', 'clinic:id,name'])
            ->orderBy('arrived_at')
            ->get();
    }

    /** Walk-in: a patient who arrives without an appointment. */
    public function store(Request $request): JsonResponse
    {
        $branchId = $request->attributes->get('branch_id');
        $data = $request->validate([
            'patient_id' => ['required', 'exists:patients,id'],
            'doctor_id' => ['required', 'exists:users,id'],
            'clinic_id' => ['required', Rule::exists('clinics', 'id')->where('branch_id', $branchId)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $visit = Visit::create($data + ['branch_id' => $branchId, 'status' => 'arrived', 'arrived_at' => now()]);

        return response()->json($visit->load(['patient:id,file_number,full_name', 'doctor:id,name', 'clinic:id,name']), 201);
    }

    public function transition(Request $request, Visit $visit): Visit
    {
        abort_unless((int) $visit->branch_id === $request->attributes->get('branch_id'), 404);
        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(Visit::TRANSITIONS))],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        if (! $visit->canMoveTo($data['status'])) {
            abort(422, __('A visit cannot move from :from to :to.', ['from' => $visit->status, 'to' => $data['status']]));
        }

        $stamp = match ($data['status']) {
            'in_progress' => 'started_at',
            'checked_out' => 'checked_out_at',
            default => 'closed_at',
        };

        $visit->update(['status' => $data['status'], $stamp => now()] + array_filter(['notes' => $data['notes'] ?? null]));
        $this->patientMessages($request)->visitClosed($visit);

        return $visit->load(['patient:id,file_number,full_name,phone,allergies', 'doctor:id,name', 'clinic:id,name']);
    }
}
