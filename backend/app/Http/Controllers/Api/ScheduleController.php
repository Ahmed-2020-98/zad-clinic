<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Clinic;
use App\Models\DoctorSchedule;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** M-02: weekly working hours of doctors per branch, and the free slots they produce. */
class ScheduleController extends Controller
{
    public function index(Request $request)
    {
        $request->validate(['doctor_id' => ['nullable', 'integer']]);

        return DoctorSchedule::query()
            ->when($request->query('doctor_id'), fn ($q, $v) => $q->where('user_id', $v))
            ->with(['doctor:id,name', 'branch:id,name_ar,name_en', 'clinic:id,name'])
            ->orderBy('weekday')
            ->orderBy('starts_at')
            ->get();
    }

    public function store(Request $request): JsonResponse
    {
        $schedule = DoctorSchedule::create($this->validated($request));
        activity('schedules')->performedOn($schedule)->causedBy($request->user())->log('created');

        return response()->json($schedule->load(['doctor:id,name', 'branch:id,name_ar,name_en', 'clinic:id,name']), 201);
    }

    public function update(Request $request, DoctorSchedule $schedule): DoctorSchedule
    {
        $schedule->update($this->validated($request, $schedule));
        activity('schedules')->performedOn($schedule)->causedBy($request->user())->log('updated');

        return $schedule->load(['doctor:id,name', 'branch:id,name_ar,name_en', 'clinic:id,name']);
    }

    public function destroy(Request $request, DoctorSchedule $schedule): JsonResponse
    {
        activity('schedules')->causedBy($request->user())->withProperties($schedule->toArray())->log('deleted');
        $schedule->delete();

        return response()->json(['ok' => true]);
    }

    /**
     * Free start times for a doctor on a date in the current branch: inside the doctor's
     * working hours, not overlapping the doctor's appointments (in any branch), with at
     * least one free clinic. Each slot lists the clinics free for the whole duration.
     */
    public function availability(Request $request): array
    {
        $data = $request->validate([
            'doctor_id' => ['required', 'integer', 'exists:users,id'],
            'date' => ['required', 'date_format:Y-m-d'],
            'duration' => ['nullable', 'integer', 'min:5', 'max:480'],
        ]);
        $branchId = $request->attributes->get('branch_id');
        $duration = (int) ($data['duration'] ?? 30);
        $day = Carbon::parse($data['date']);

        $windows = DoctorSchedule::query()
            ->where('user_id', $data['doctor_id'])
            ->where('branch_id', $branchId)
            ->where('weekday', $day->dayOfWeek)
            ->orderBy('starts_at')
            ->get();

        $active = fn ($q) => $q->whereIn('status', ['booked', 'attended'])->whereDate('starts_at', $day);
        $doctorBusy = Appointment::query()->where('doctor_id', $data['doctor_id'])->where($active)->get(['starts_at', 'ends_at']);
        $clinics = Clinic::query()->where('branch_id', $branchId)->where('is_active', true)->orderBy('id')->pluck('id');
        $clinicBusy = Appointment::query()->whereIn('clinic_id', $clinics)->where($active)->get(['clinic_id', 'starts_at', 'ends_at'])->groupBy('clinic_id');

        $overlaps = fn ($list, Carbon $s, Carbon $e) => $list->contains(fn ($a) => $a->starts_at < $e && $a->ends_at > $s);
        $now = now();
        $slots = [];

        foreach ($windows as $window) {
            $cursor = $day->copy()->setTimeFromTimeString($window->starts_at);
            $end = $day->copy()->setTimeFromTimeString($window->ends_at);
            $preferred = $window->clinic_id ? collect([$window->clinic_id]) : $clinics;

            for (; $cursor->copy()->addMinutes($duration) <= $end; $cursor->addMinutes(15)) {
                $slotEnd = $cursor->copy()->addMinutes($duration);
                if ($cursor < $now || $overlaps($doctorBusy, $cursor, $slotEnd)) {
                    continue;
                }
                $free = $preferred->filter(fn ($id) => ! $overlaps($clinicBusy->get($id, collect()), $cursor, $slotEnd))->values();
                if ($free->isNotEmpty()) {
                    $slots[$cursor->format('H:i')] = ['time' => $cursor->format('H:i'), 'clinic_ids' => $free->all()];
                }
            }
        }

        return [
            'windows' => $windows->map(fn ($w) => ['starts_at' => substr($w->starts_at, 0, 5), 'ends_at' => substr($w->ends_at, 0, 5), 'clinic_id' => $w->clinic_id])->values(),
            'slots' => array_values($slots),
        ];
    }

    private function validated(Request $request, ?DoctorSchedule $existing = null): array
    {
        $data = $request->validate([
            'user_id' => [$existing ? 'sometimes' : 'required', 'integer', 'exists:users,id'],
            'branch_id' => [$existing ? 'sometimes' : 'required', 'integer', 'exists:branches,id'],
            'clinic_id' => ['nullable', 'integer'],
            'weekday' => [$existing ? 'sometimes' : 'required', 'integer', 'between:0,6'],
            'starts_at' => [$existing ? 'sometimes' : 'required', 'date_format:H:i'],
            'ends_at' => [$existing ? 'sometimes' : 'required', 'date_format:H:i', 'after:starts_at'],
        ]);
        $merged = array_merge(['clinic_id' => null], $existing?->only(['user_id', 'branch_id', 'clinic_id', 'weekday', 'starts_at', 'ends_at']) ?? [], $data);
        $merged['starts_at'] = substr($merged['starts_at'], 0, 5);
        $merged['ends_at'] = substr($merged['ends_at'], 0, 5);

        $doctor = User::find($merged['user_id']);
        if (! $doctor?->hasRole('doctor')) {
            throw ValidationException::withMessages(['user_id' => __('The selected user is not a doctor.')]);
        }
        if (! $doctor->branches()->whereKey($merged['branch_id'])->exists()) {
            throw ValidationException::withMessages(['branch_id' => __('The doctor does not work in this branch.')]);
        }
        if ($merged['clinic_id'] && ! Clinic::where('id', $merged['clinic_id'])->where('branch_id', $merged['branch_id'])->exists()) {
            throw ValidationException::withMessages(['clinic_id' => __('The clinic is not in this branch.')]);
        }
        $clash = DoctorSchedule::query()
            ->where('user_id', $merged['user_id'])
            ->where('weekday', $merged['weekday'])
            ->when($existing, fn ($q) => $q->whereKeyNot($existing->id))
            ->where('starts_at', '<', $merged['ends_at'].':00')
            ->where('ends_at', '>', $merged['starts_at'].':00')
            ->exists();
        if ($clash) {
            throw ValidationException::withMessages(['starts_at' => __('These hours overlap another shift of the same doctor.')]);
        }

        return $merged;
    }
}
