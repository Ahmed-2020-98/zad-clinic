<?php

use App\Models\Appointment;
use App\Models\Installment;
use App\Models\Message;
use App\Models\OrthoCase;
use App\Models\Procedure;
use App\Models\TreatmentItem;
use Illuminate\Support\Carbon;

beforeEach(function () {
    Carbon::setTestNow('2026-11-09 09:00');
    $this->doctor = makeUser('doctor', ['MN']);
    $this->reception = makeUser('reception', ['MN']);
    $this->clinic = branch('MN')->clinics()->first();
});

function appointmentFor($patient, string $start, string $status = 'booked'): Appointment
{
    return Appointment::create([
        'branch_id' => branch('MN')->id, 'clinic_id' => test()->clinic->id, 'doctor_id' => test()->doctor->id,
        'patient_id' => $patient->id, 'starts_at' => $start, 'ends_at' => Carbon::parse($start)->addMinutes(30), 'status' => $status,
    ]);
}

it('raises an ortho alert after 30 days without contact and keeps it until a booking', function () {
    $patient = makePatient();
    $case = OrthoCase::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'doctor_id' => $this->doctor->id, 'appliance' => 'fixed_metal', 'started_on' => '2026-08-01']);
    appointmentFor($patient, '2026-10-12 10:00', 'attended'); // 28 days ago
    actingInBranch($this->reception)->getJson('/api/follow-ups')->assertOk()->assertJsonCount(0, 'ortho');

    Carbon::setTestNow('2026-11-11 09:00'); // 30 days
    actingInBranch($this->reception)->getJson('/api/follow-ups')
        ->assertJsonCount(1, 'ortho')
        ->assertJsonPath('ortho.0.subject_id', $case->id)
        ->assertJsonPath('ortho.0.days_since_contact', 30)
        ->assertJsonPath('ortho.0.patient.id', $patient->id)
        ->assertJsonPath('total', 1);

    // A call attempt shows on the alert but does not clear it.
    actingInBranch($this->reception)->postJson('/api/follow-ups/calls', ['patient_id' => $patient->id, 'kind' => 'ortho', 'outcome' => 'no_answer'])->assertCreated();
    actingInBranch($this->reception)->getJson('/api/follow-ups')->assertJsonCount(1, 'ortho')->assertJsonPath('ortho.0.last_call.outcome', 'no_answer');

    // Booking (in any branch) clears it; a cancelled booking brings it back.
    $next = appointmentFor($patient, '2026-11-20 10:00');
    actingInBranch($this->reception)->getJson('/api/follow-ups/count')->assertJsonPath('total', 0);
    $next->update(['status' => 'cancelled']);
    actingInBranch($this->reception)->getJson('/api/follow-ups/count')->assertJsonPath('total', 1);

    $case->update(['status' => 'completed']);
    actingInBranch($this->reception)->getJson('/api/follow-ups/count')->assertJsonPath('total', 0);
});

it('raises an implant alert for open implant work with no visit for 30 days', function () {
    $patient = makePatient();
    $implant = Procedure::create(['name_ar' => 'زراعة سن', 'name_en' => 'Implant', 'category' => 'surgery', 'scope' => 'tooth', 'price' => 1500000, 'is_implant' => true]);
    $filling = Procedure::create(['name_ar' => 'حشو', 'name_en' => 'Filling', 'category' => 'restorative', 'scope' => 'surface', 'price' => 80000]);
    $add = fn (Procedure $p, string $status, string $at) => TreatmentItem::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'procedure_id' => $p->id, 'tooth' => 36, 'surfaces' => 'O', 'price' => $p->price, 'status' => $status, 'diagnosed_by' => $this->doctor->id, 'diagnosed_at' => $at]);

    $add($filling, 'diagnosed', '2026-09-01'); // not implant work: never an alert
    $crown = $add($implant, 'planned', '2026-09-20');
    appointmentFor($patient, '2026-10-01 10:00', 'attended');

    actingInBranch($this->reception)->getJson('/api/follow-ups')
        ->assertJsonCount(1, 'implant')
        ->assertJsonPath('implant.0.days_since_contact', 39)
        ->assertJsonPath('implant.0.open_items.0', 'زراعة سن (36)');

    // Another branch has its own list.
    actingInBranch(makeUser('reception', ['MS']), 'MS')->getJson('/api/follow-ups')->assertJsonPath('total', 0);

    $crown->update(['status' => 'completed']);
    actingInBranch($this->reception)->getJson('/api/follow-ups')->assertJsonCount(0, 'implant');
});

it('lists overdue installments until they are collected and sends the patient a reminder', function () {
    $patient = makePatient(['full_name' => 'هالة سمير أحمد علي', 'phone' => '01122223333']);
    branch('MN')->update(['phone' => '0502000000']);
    $filling = Procedure::create(['name_ar' => 'حشو', 'name_en' => 'Filling', 'category' => 'restorative', 'scope' => 'surface', 'price' => 60000]);
    $item = TreatmentItem::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'procedure_id' => $filling->id, 'tooth' => 11, 'surfaces' => 'O', 'price' => 60000, 'diagnosed_by' => $this->doctor->id, 'diagnosed_at' => now()]);
    $plan = actingInBranch($this->reception)->postJson("/api/patients/{$patient->id}/installment-plans", ['item_ids' => [$item->id], 'count' => 2, 'first_due_on' => '2026-11-20'])->assertCreated()->json();

    actingInBranch($this->reception)->getJson('/api/follow-ups')->assertJsonCount(0, 'installments');

    Carbon::setTestNow('2026-12-25 09:00');
    actingInBranch($this->reception)->getJson('/api/follow-ups')
        ->assertJsonCount(1, 'installments')
        ->assertJsonPath('installments.0.overdue_count', 2)
        ->assertJsonPath('installments.0.overdue_amount', 60000)
        ->assertJsonPath('installments.0.days_overdue', 35);

    actingInBranch($this->reception)->postJson('/api/follow-ups/remind', ['patient_id' => $patient->id, 'kind' => 'installment'])->assertCreated();
    $reminder = Message::where('kind', 'installment_overdue')->sole();
    expect($reminder)->status->toBe('sent')->body->toContain('هالة')->toContain('600.00 ج.م')->toContain('2026/11/20');
    // Twice in a day is the same message.
    actingInBranch($this->reception)->postJson('/api/follow-ups/remind', ['patient_id' => $patient->id, 'kind' => 'installment'])->assertCreated();
    expect(Message::where('kind', 'installment_overdue')->count())->toBe(1);

    foreach (Installment::where('installment_plan_id', $plan['id'])->get() as $inst) {
        actingInBranch($this->reception)->postJson("/api/installments/{$inst->id}/collect", ['method' => 'cash'])->assertOk();
    }
    actingInBranch($this->reception)->getJson('/api/follow-ups')->assertJsonPath('total', 0);
    actingInBranch($this->reception)->postJson('/api/follow-ups/remind', ['patient_id' => $patient->id, 'kind' => 'installment'])->assertJsonValidationErrors('patient_id');
});

it('keeps follow-ups to staff who handle them', function () {
    actingInBranch(makeUser('assistant', ['MN']))->getJson('/api/follow-ups')->assertForbidden();
    actingInBranch($this->doctor)->getJson('/api/follow-ups')->assertForbidden();
});
