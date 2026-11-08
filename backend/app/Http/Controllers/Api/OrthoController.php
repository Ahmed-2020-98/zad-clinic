<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\OrthoCase;
use App\Models\OrthoRecord;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** M-05: orthodontic cases, stages per arch and wire changes. */
class OrthoController extends Controller
{
    public function index(Patient $patient)
    {
        return OrthoCase::with(['doctor:id,name', 'branch:id,name_ar,name_en', 'records.recorder:id,name'])
            ->where('patient_id', $patient->id)
            ->latest('started_on')
            ->get()
            ->map(fn (OrthoCase $case) => $this->withContact($case));
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'appliance' => ['required', Rule::in(OrthoCase::APPLIANCES)],
            'started_on' => ['required', 'date', 'before_or_equal:today'],
            'doctor_id' => ['nullable', 'integer', 'exists:users,id'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $doctor = User::find($data['doctor_id'] ?? $request->user()->id);
        if (! $doctor?->hasRole('doctor')) {
            throw ValidationException::withMessages(['doctor_id' => __('The selected user is not a doctor.')]);
        }
        if (OrthoCase::where('patient_id', $patient->id)->whereIn('status', ['active', 'retention'])->exists()) {
            throw ValidationException::withMessages(['appliance' => __('This patient already has an open orthodontic case.')]);
        }

        $case = OrthoCase::create([
            'patient_id' => $patient->id,
            'branch_id' => $request->attributes->get('branch_id'),
            'doctor_id' => $doctor->id,
            'appliance' => $data['appliance'],
            'started_on' => $data['started_on'],
            'notes' => $data['notes'] ?? null,
        ]);

        return response()->json($this->withContact($case->load(['doctor:id,name', 'branch:id,name_ar,name_en', 'records'])), 201);
    }

    public function update(Request $request, OrthoCase $case): array
    {
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(['active', 'retention', 'completed', 'discontinued'])],
            'ended_on' => ['nullable', 'date', 'after_or_equal:'.$case->started_on->toDateString()],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        if (in_array($data['status'] ?? null, ['completed', 'discontinued'], true)) {
            $data['ended_on'] ??= today()->toDateString();
        }
        $case->update($data);

        return $this->withContact($case->load(['doctor:id,name', 'branch:id,name_ar,name_en', 'records.recorder:id,name']));
    }

    /** One adjustment visit for one arch: the stage reached and the wire placed. */
    public function record(Request $request, OrthoCase $case): JsonResponse
    {
        abort_unless(in_array($case->status, ['active', 'retention'], true), 422, __('This orthodontic case is closed.'));
        $data = $request->validate([
            'arch' => ['required', Rule::in(['upper', 'lower'])],
            'stage' => ['required', 'integer', 'min:1', 'max:50'],
            'wire_size' => ['nullable', Rule::in(OrthoCase::WIRES)],
            'wire_material' => ['nullable', 'required_with:wire_size', Rule::in(['niti', 'ss'])],
            'notes' => ['nullable', 'string', 'max:1000'],
            'recorded_on' => ['nullable', 'date', 'before_or_equal:today'],
            'visit_id' => ['nullable', Rule::exists('visits', 'id')->where('patient_id', $case->patient_id)],
        ]);

        $record = $case->records()->create($data + [
            'recorded_by' => $request->user()->id,
            'recorded_on' => $data['recorded_on'] ?? today()->toDateString(),
        ]);

        return response()->json($record->load('recorder:id,name'), 201);
    }

    /**
     * Last contact = latest stage record or attended appointment; next = upcoming booked appointment.
     * An active case with no contact and nothing booked for 30 days is overdue (leakage, spec P6).
     */
    private function withContact(OrthoCase $case): array
    {
        $lastRecord = OrthoRecord::where('ortho_case_id', $case->id)->max('recorded_on');
        $lastVisit = Appointment::where('patient_id', $case->patient_id)->where('status', 'attended')->max('starts_at');
        $next = Appointment::where('patient_id', $case->patient_id)->where('status', 'booked')->where('starts_at', '>=', now())->min('starts_at');

        $last = collect([$lastRecord, $lastVisit, $case->started_on])->filter()->map(fn ($d) => Carbon::parse($d))->max();
        $days = (int) $last->startOfDay()->diffInDays(today());

        return $case->toArray() + [
            'last_contact_on' => $last->toDateString(),
            'days_since_contact' => $days,
            'next_appointment_at' => $next,
            'overdue' => $case->status === 'active' && ! $next && $days >= OrthoCase::LEAKAGE_DAYS,
        ];
    }
}
