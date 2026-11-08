<?php

use App\Models\Appointment;
use App\Models\Clinic;
use Illuminate\Support\Carbon;

beforeEach(function () {
    // A fixed Sunday morning so "now" never hides the slots under test.
    Carbon::setTestNow(Carbon::parse('2026-11-08 08:00'));
    $this->admin = makeUser('admin', ['MN', 'MS']);
    $this->admin->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    $this->doctor = makeUser('doctor', ['MN']);
});

it('adds a weekly shift and refuses overlapping or foreign-branch shifts', function () {
    $shift = ['user_id' => $this->doctor->id, 'branch_id' => branch('MN')->id, 'weekday' => 0, 'starts_at' => '10:00', 'ends_at' => '14:00'];

    actingInBranch($this->admin)->postJson('/api/schedules', $shift)->assertCreated();
    actingInBranch($this->admin)->postJson('/api/schedules', array_merge($shift, ['starts_at' => '13:00', 'ends_at' => '15:00']))
        ->assertJsonValidationErrors('starts_at');
    actingInBranch($this->admin)->postJson('/api/schedules', array_merge($shift, ['branch_id' => branch('MS')->id, 'weekday' => 1]))
        ->assertJsonValidationErrors('branch_id');
    actingInBranch($this->admin)->postJson('/api/schedules', array_merge($shift, ['starts_at' => '15:00', 'ends_at' => '14:00']))
        ->assertJsonValidationErrors('ends_at');
});

it('lists free slots inside working hours, skipping the doctor\'s appointments', function () {
    $this->doctor->schedules()->create(['branch_id' => branch('MN')->id, 'weekday' => 0, 'starts_at' => '10:00', 'ends_at' => '12:00']);
    Appointment::create([
        'branch_id' => branch('MN')->id,
        'clinic_id' => Clinic::where('branch_id', branch('MN')->id)->first()->id,
        'doctor_id' => $this->doctor->id,
        'patient_id' => makePatient()->id,
        'starts_at' => '2026-11-08 10:30',
        'ends_at' => '2026-11-08 11:00',
    ]);

    $slots = actingInBranch(makeUser('reception'))
        ->getJson("/api/availability?doctor_id={$this->doctor->id}&date=2026-11-08&duration=30")
        ->assertOk()
        ->assertJsonPath('windows.0.starts_at', '10:00')
        ->json('slots');

    expect(collect($slots)->pluck('time')->all())->toBe(['10:00', '11:00', '11:15', '11:30']);
});

it('has no slots on a day off', function () {
    $this->doctor->schedules()->create(['branch_id' => branch('MN')->id, 'weekday' => 0, 'starts_at' => '10:00', 'ends_at' => '12:00']);

    actingInBranch(makeUser('reception'))
        ->getJson("/api/availability?doctor_id={$this->doctor->id}&date=2026-11-09")
        ->assertJsonPath('slots', []);
});
