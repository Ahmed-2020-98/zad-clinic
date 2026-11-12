<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Clinic;
use App\Models\Lead;
use App\Models\User;
use App\Models\Visit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** M-02: appointments of the current branch. */
class AppointmentController extends Controller
{
    public function index(Request $request)
    {
        $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'clinic_id' => ['nullable', 'integer'],
            'doctor_id' => ['nullable', 'integer'],
            'patient_id' => ['nullable', 'integer'],
        ]);
        $from = Carbon::parse($request->query('from', today()->toDateString()))->startOfDay();
        $to = Carbon::parse($request->query('to', $from->toDateString()))->endOfDay();

        return Appointment::query()
            ->inBranch($request->attributes->get('branch_id'))
            ->whereBetween('starts_at', [$from, $to])
            ->when($request->query('clinic_id'), fn ($q, $v) => $q->where('clinic_id', $v))
            ->when($request->query('doctor_id'), fn ($q, $v) => $q->where('doctor_id', $v))
            ->when($request->query('patient_id'), fn ($q, $v) => $q->where('patient_id', $v))
            ->with(['patient:id,file_number,full_name,phone', 'doctor:id,name', 'clinic:id,name', 'visit:id,appointment_id,status'])
            ->orderBy('starts_at')
            ->get();
    }

    public function store(Request $request): JsonResponse
    {
        $branchId = $request->attributes->get('branch_id');
        $data = $request->validate([
            'clinic_id' => ['required', Rule::exists('clinics', 'id')->where('branch_id', $branchId)],
            'doctor_id' => ['required', 'exists:users,id'],
            'patient_id' => ['required', 'exists:patients,id'],
            'starts_at' => ['required', 'date', 'after_or_equal:today'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $this->ensureDoctor($data['doctor_id']);

        $appointment = $this->book($data + ['branch_id' => $branchId, 'created_by' => $request->user()->id]);
        $this->patientMessages($request)->appointmentSaved($appointment);
        // M-15: a booking closes the patient's open leads in this branch (leads are branch-scoped) as "booked".
        Lead::inBranch($branchId)->where('patient_id', $appointment->patient_id)->whereIn('status', ['new', 'contacted'])->update(['status' => 'booked']);

        return response()->json($appointment->load(['patient:id,file_number,full_name,phone', 'doctor:id,name', 'clinic:id,name']), 201);
    }

    /** Reschedule or cancel. */
    public function update(Request $request, Appointment $appointment): Appointment
    {
        $this->ensureInBranch($request, $appointment);
        $data = $request->validate([
            'starts_at' => ['sometimes', 'date'],
            'ends_at' => ['required_with:starts_at', 'date', 'after:starts_at'],
            'clinic_id' => ['sometimes', Rule::exists('clinics', 'id')->where('branch_id', $appointment->branch_id)],
            'doctor_id' => ['sometimes', 'exists:users,id'],
            'status' => ['sometimes', Rule::in(['cancelled', 'no_show'])],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        abort_if($appointment->status === 'attended', 422, __('An attended appointment cannot be changed.'));

        if (isset($data['starts_at']) || isset($data['clinic_id']) || isset($data['doctor_id'])) {
            if (isset($data['doctor_id'])) {
                $this->ensureDoctor($data['doctor_id']);
            }

            $appointment = $this->book(array_merge($appointment->only(['clinic_id', 'doctor_id', 'starts_at', 'ends_at']), $data), $appointment);
        } else {
            $appointment->update($data);
        }
        $this->patientMessages($request)->appointmentSaved($appointment);

        return $appointment;
    }

    /** Reception logs the patient's arrival: opens the visit and starts the wait clock. */
    public function checkIn(Request $request, Appointment $appointment): JsonResponse
    {
        $this->ensureInBranch($request, $appointment);
        abort_unless($appointment->status === 'booked', 422, __('Only a booked appointment can be checked in.'));

        $visit = DB::transaction(function () use ($appointment) {
            $appointment->update(['status' => 'attended']);

            return Visit::create([
                'branch_id' => $appointment->branch_id,
                'clinic_id' => $appointment->clinic_id,
                'doctor_id' => $appointment->doctor_id,
                'patient_id' => $appointment->patient_id,
                'appointment_id' => $appointment->id,
                'status' => 'arrived',
                'arrived_at' => now(),
            ]);
        });
        $this->patientMessages($request)->appointmentSaved($appointment);

        return response()->json($visit, 201);
    }

    /**
     * Create or move an appointment, refusing overlaps in the same clinic or with the same doctor.
     * The clinic row is locked so two receptionists cannot book the same slot at once.
     */
    private function book(array $data, ?Appointment $existing = null): Appointment
    {
        $data['starts_at'] = Carbon::parse($data['starts_at'])->seconds(0);
        $data['ends_at'] = Carbon::parse($data['ends_at'])->seconds(0);

        return DB::transaction(function () use ($data, $existing) {
            Clinic::query()->whereKey($data['clinic_id'])->lockForUpdate()->first();

            $conflict = fn (string $column) => Appointment::query()
                ->where($column, $data[$column])
                ->when($existing, fn ($q) => $q->whereKeyNot($existing->id))
                ->overlapping($data['starts_at'], $data['ends_at'])
                ->exists();

            if ($conflict('clinic_id')) {
                throw ValidationException::withMessages(['starts_at' => __('This clinic is already booked at this time.')]);
            }
            if ($conflict('doctor_id')) {
                throw ValidationException::withMessages(['doctor_id' => __('This doctor already has an appointment at this time.')]);
            }

            if ($existing) {
                $existing->update($data);

                return $existing;
            }

            return Appointment::create($data);
        });
    }

    private function ensureDoctor(int $userId): void
    {
        if (! User::find($userId)?->hasRole('doctor')) {
            throw ValidationException::withMessages(['doctor_id' => __('The selected user is not a doctor.')]);
        }
    }

    private function ensureInBranch(Request $request, Appointment $appointment): void
    {
        abort_unless((int) $appointment->branch_id === $request->attributes->get('branch_id'), 404);
    }
}
