<?php

use App\Models\Appointment;
use App\Models\Clinic;

it('refuses a branch the user does not belong to', function () {
    $reception = makeUser('reception', ['MN']);

    actingInBranch($reception, 'MS')->getJson('/api/appointments')
        ->assertForbidden()
        ->assertJsonPath('code', 'branch_forbidden');
});

it('only lists appointments of the current branch, but patients are shared', function () {
    $doctor = makeUser('doctor', ['MN', 'MS']);
    $patient = makePatient();
    foreach (['MN', 'MS'] as $code) {
        Appointment::create([
            'branch_id' => branch($code)->id,
            'clinic_id' => Clinic::where('branch_id', branch($code)->id)->first()->id,
            'doctor_id' => $doctor->id,
            'patient_id' => $patient->id,
            'starts_at' => today()->setTime(10, 0),
            'ends_at' => today()->setTime(10, 30),
        ]);
    }

    $reception = makeUser('reception', ['MS']);
    actingInBranch($reception, 'MS')->getJson('/api/appointments')
        ->assertOk()
        ->assertJsonCount(1)
        ->assertJsonPath('0.branch_id', branch('MS')->id);

    actingInBranch($reception, 'MS')->getJson("/api/patients/{$patient->id}")->assertOk();
});

it('lets the owner work in every branch', function () {
    $owner = makeUser('owner', []);
    $owner->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();

    actingInBranch($owner, 'MS')->getJson('/api/appointments')->assertOk();
});

it('enforces permissions per role', function () {
    $assistant = makeUser('assistant', ['MN']);

    actingInBranch($assistant)->postJson('/api/patients', ['full_name' => 'x', 'phone' => '01111111111'])->assertForbidden();
    actingInBranch($assistant)->getJson('/api/patients')->assertOk();
});
