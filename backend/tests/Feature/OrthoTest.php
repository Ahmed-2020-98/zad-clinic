<?php

use Illuminate\Support\Carbon;

beforeEach(function () {
    $this->doctor = makeUser('doctor', ['MN']);
    $this->patient = makePatient();
});

it('opens a case and records a stage with the wire (P3 acceptance)', function () {
    $case = actingInBranch($this->doctor)->postJson("/api/patients/{$this->patient->id}/ortho", [
        'appliance' => 'fixed_metal', 'started_on' => today()->toDateString(),
    ])->assertCreated()->assertJsonPath('status', 'active')->json();

    actingInBranch($this->doctor)->postJson("/api/ortho-cases/{$case['id']}/records", [
        'arch' => 'upper', 'stage' => 1, 'wire_size' => '14', 'wire_material' => 'niti',
    ])->assertCreated()->assertJsonPath('wire_size', '14');

    actingInBranch($this->doctor)->postJson("/api/ortho-cases/{$case['id']}/records", ['arch' => 'upper', 'stage' => 2, 'wire_size' => '20x20'])
        ->assertJsonValidationErrors(['wire_size', 'wire_material']);

    actingInBranch($this->doctor)->getJson("/api/patients/{$this->patient->id}/ortho")
        ->assertJsonPath('0.records.0.stage', 1)
        ->assertJsonPath('0.overdue', false);

    actingInBranch($this->doctor)->postJson("/api/patients/{$this->patient->id}/ortho", ['appliance' => 'clear_aligners', 'started_on' => today()->toDateString()])
        ->assertJsonValidationErrors('appliance');
});

it('flags an active case with no contact for 30 days', function () {
    Carbon::setTestNow('2026-11-08 10:00');
    $case = actingInBranch($this->doctor)->postJson("/api/patients/{$this->patient->id}/ortho", ['appliance' => 'fixed_metal', 'started_on' => '2026-09-01'])->json();
    actingInBranch($this->doctor)->postJson("/api/ortho-cases/{$case['id']}/records", ['arch' => 'lower', 'stage' => 1, 'recorded_on' => '2026-10-01'])->assertCreated();

    actingInBranch($this->doctor)->getJson("/api/patients/{$this->patient->id}/ortho")
        ->assertJsonPath('0.days_since_contact', 38)
        ->assertJsonPath('0.overdue', true);

    actingInBranch($this->doctor)->patchJson("/api/ortho-cases/{$case['id']}", ['status' => 'completed'])
        ->assertOk()->assertJsonPath('overdue', false)->assertJsonPath('ended_on', '2026-11-08T00:00:00.000000Z');
});

it('keeps ortho editing to doctors', function () {
    actingInBranch(makeUser('reception'))->postJson("/api/patients/{$this->patient->id}/ortho", ['appliance' => 'fixed_metal', 'started_on' => today()->toDateString()])
        ->assertForbidden();
});
