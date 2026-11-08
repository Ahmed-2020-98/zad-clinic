<?php

use App\Models\Clinic;

beforeEach(function () {
    $this->reception = makeUser('reception', ['MN']);
    $this->doctor = makeUser('doctor', ['MN']);
    $this->otherDoctor = makeUser('doctor', ['MN']);
    $this->clinics = Clinic::where('branch_id', branch('MN')->id)->orderBy('id')->get();
    $this->slot = fn (string $from, string $to, array $extra = []) => array_merge([
        'clinic_id' => $this->clinics[0]->id,
        'doctor_id' => $this->doctor->id,
        'patient_id' => makePatient()->id,
        'starts_at' => today()->addDay()->format('Y-m-d')." {$from}",
        'ends_at' => today()->addDay()->format('Y-m-d')." {$to}",
    ], $extra);
});

it('books an appointment in the current branch', function () {
    actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:00', '10:30'))
        ->assertCreated()
        ->assertJsonPath('branch_id', branch('MN')->id)
        ->assertJsonPath('status', 'booked');
});

it('refuses two patients in the same clinic at the same time', function () {
    actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:00', '10:30'))->assertCreated();

    actingInBranch($this->reception)
        ->postJson('/api/appointments', ($this->slot)('10:15', '10:45', ['doctor_id' => $this->otherDoctor->id]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors('starts_at');
});

it('refuses the same doctor in two clinics at the same time', function () {
    actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:00', '10:30'))->assertCreated();

    actingInBranch($this->reception)
        ->postJson('/api/appointments', ($this->slot)('10:00', '10:30', ['clinic_id' => $this->clinics[1]->id]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors('doctor_id');
});

it('allows back-to-back slots and reuses a cancelled slot', function () {
    $first = actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:00', '10:30'))->json('id');
    actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:30', '11:00'))->assertCreated();

    actingInBranch($this->reception)->patchJson("/api/appointments/{$first}", ['status' => 'cancelled'])->assertOk();
    actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:00', '10:30'))->assertCreated();
});

it('refuses a clinic from another branch and a non-doctor', function () {
    $msClinic = Clinic::where('branch_id', branch('MS')->id)->first();

    actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:00', '10:30', ['clinic_id' => $msClinic->id]))
        ->assertJsonValidationErrors('clinic_id');
    actingInBranch($this->reception)->postJson('/api/appointments', ($this->slot)('10:00', '10:30', ['doctor_id' => $this->reception->id]))
        ->assertJsonValidationErrors('doctor_id');
});
