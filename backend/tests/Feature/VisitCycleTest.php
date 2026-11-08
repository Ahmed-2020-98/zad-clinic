<?php

use App\Models\Appointment;
use App\Models\Clinic;
use Illuminate\Support\Carbon;

it('runs the full visit cycle and computes the wait time (P2 acceptance)', function () {
    Carbon::setTestNow(today()->setTime(10, 0));
    $reception = makeUser('reception', ['MN']);
    $doctor = makeUser('doctor', ['MN']);
    $appointment = Appointment::create([
        'branch_id' => branch('MN')->id,
        'clinic_id' => Clinic::where('branch_id', branch('MN')->id)->first()->id,
        'doctor_id' => $doctor->id,
        'patient_id' => makePatient()->id,
        'starts_at' => now(),
        'ends_at' => now()->addMinutes(30),
    ]);

    $visit = actingInBranch($reception)->postJson("/api/appointments/{$appointment->id}/check-in")
        ->assertCreated()
        ->assertJsonPath('status', 'arrived')
        ->json();
    expect($appointment->fresh()->status)->toBe('attended');

    // The doctor's queue shows the waiting patient.
    actingInBranch($doctor)->getJson('/api/visits?mine=1')->assertJsonCount(1)->assertJsonPath('0.status', 'arrived');

    Carbon::setTestNow(now()->addMinutes(17));
    actingInBranch($doctor)->patchJson("/api/visits/{$visit['id']}/status", ['status' => 'in_progress'])
        ->assertOk()
        ->assertJsonPath('wait_seconds', 17 * 60);

    Carbon::setTestNow(now()->addMinutes(40));
    actingInBranch($doctor)->patchJson("/api/visits/{$visit['id']}/status", ['status' => 'checked_out'])->assertOk();
    actingInBranch($reception)->patchJson("/api/visits/{$visit['id']}/status", ['status' => 'needs_follow_up'])
        ->assertOk()
        ->assertJsonPath('status', 'needs_follow_up')
        ->assertJsonPath('wait_seconds', 17 * 60);
});

it('refuses skipping steps of the cycle', function () {
    $reception = makeUser('reception', ['MN']);
    $doctor = makeUser('doctor', ['MN']);
    $visit = actingInBranch($reception)->postJson('/api/visits', [
        'patient_id' => makePatient()->id,
        'doctor_id' => $doctor->id,
        'clinic_id' => Clinic::where('branch_id', branch('MN')->id)->first()->id,
    ])->assertCreated()->json();

    actingInBranch($reception)->patchJson("/api/visits/{$visit['id']}/status", ['status' => 'completed'])->assertUnprocessable();
});

it('cannot check in the same appointment twice', function () {
    $reception = makeUser('reception', ['MN']);
    $appointment = Appointment::create([
        'branch_id' => branch('MN')->id,
        'clinic_id' => Clinic::where('branch_id', branch('MN')->id)->first()->id,
        'doctor_id' => makeUser('doctor')->id,
        'patient_id' => makePatient()->id,
        'starts_at' => now(),
        'ends_at' => now()->addMinutes(30),
    ]);

    actingInBranch($reception)->postJson("/api/appointments/{$appointment->id}/check-in")->assertCreated();
    actingInBranch($reception)->postJson("/api/appointments/{$appointment->id}/check-in")->assertUnprocessable();
});
