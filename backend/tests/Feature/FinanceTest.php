<?php

use App\Models\DoctorCompensation;
use App\Models\Lab;
use App\Models\LabPrice;
use App\Models\Procedure;
use App\Models\TreatmentItem;
use App\Models\User;
use Illuminate\Support\Carbon;

function manager(string $role = 'owner'): User
{
    $u = makeUser($role, ['MN', 'MS']);
    $u->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();

    return $u;
}

/** A completed procedure for a doctor on a date, the way the system would record it. */
function doneItem(User $doctor, Procedure $proc, string $when, ?int $price = null): TreatmentItem
{
    return TreatmentItem::create([
        'patient_id' => makePatient()->id, 'branch_id' => branch('MN')->id, 'procedure_id' => $proc->id, 'tooth' => 11,
        'price' => $price ?? $proc->price, 'status' => 'completed', 'diagnosed_by' => $doctor->id, 'diagnosed_at' => $when,
        'performed_by' => $doctor->id, 'performed_at' => $when,
    ]);
}

beforeEach(function () {
    Carbon::setTestNow('2026-11-20 12:00');
    $this->owner = manager('owner');
    $this->doctor = makeUser('doctor', ['MN']);
    $this->crown = Procedure::create(['name_ar' => 'تاج', 'name_en' => 'Crown', 'category' => 'prosthodontic', 'scope' => 'tooth', 'price' => 100000, 'requires_lab' => true]);
    $this->filling = Procedure::create(['name_ar' => 'حشو', 'name_en' => 'Filling', 'category' => 'restorative', 'scope' => 'tooth', 'price' => 50000]);
    $this->lab = Lab::create(['name' => 'معمل النور']);
    LabPrice::create(['lab_id' => $this->lab->id, 'procedure_id' => $this->crown->id, 'price' => 20000]);
});

it('matches the proposal example: crown 1000 − lab 200 = 800 × 20% → 160 doctor, 640 center (P4 acceptance)', function () {
    actingInBranch($this->owner)->postJson("/api/doctors/{$this->doctor->id}/compensations", [
        'scheme' => 'percentage', 'percentage' => 2000, 'effective_from' => '2026-01-01',
    ])->assertCreated();

    $item = doneItem($this->doctor, $this->crown, '2026-11-05 11:00');
    actingInBranch($this->owner)->postJson("/api/patients/{$item->patient_id}/lab-cases", ['lab_id' => $this->lab->id, 'treatment_item_id' => $item->id])
        ->assertCreated()->assertJsonPath('cost', 20000);

    actingInBranch($this->owner)->getJson("/api/earnings/{$this->doctor->id}?month=2026-11")
        ->assertOk()
        ->assertJsonPath('rows.0.net', 80000)
        ->assertJsonPath('rows.0.doctor_share', 16000)
        ->assertJsonPath('rows.0.center_share', 64000)
        ->assertJsonPath('totals.earned', 16000)
        ->assertJsonPath('totals.center_profit', 64000);
});

it('applies salary + bonus above target, and per-piece rates', function () {
    $sara = makeUser('doctor', ['MN']);
    DoctorCompensation::create(['user_id' => $this->doctor->id, 'scheme' => 'salary_target', 'salary' => 500000, 'target' => 100000, 'bonus_percentage' => 1000, 'effective_from' => '2026-01-01', 'created_by' => $this->owner->id]);
    doneItem($this->doctor, $this->filling, '2026-11-03 10:00');
    doneItem($this->doctor, $this->filling, '2026-11-04 10:00');
    doneItem($this->doctor, $this->filling, '2026-11-06 10:00'); // net 1500 EGP, 500 above target

    actingInBranch($this->owner)->getJson("/api/earnings/{$this->doctor->id}?month=2026-11")
        ->assertJsonPath('totals.salary', 500000)
        ->assertJsonPath('totals.bonus', 5000)
        ->assertJsonPath('totals.earned', 505000);

    actingInBranch($this->owner)->postJson("/api/doctors/{$sara->id}/compensations", [
        'scheme' => 'per_piece', 'effective_from' => '2026-11-01', 'rates' => [['procedure_id' => $this->filling->id, 'amount' => 7500]],
    ])->assertCreated();
    doneItem($sara, $this->filling, '2026-11-10 10:00');
    doneItem($sara, $this->crown, '2026-11-11 10:00');

    actingInBranch($this->owner)->getJson("/api/earnings/{$sara->id}?month=2026-11")
        ->assertJsonPath('totals.earned', 7500)
        ->assertJsonPath('missing_rates.0', 'تاج');
});

it('uses the scheme in force for each month', function () {
    DoctorCompensation::create(['user_id' => $this->doctor->id, 'scheme' => 'percentage', 'percentage' => 2000, 'effective_from' => '2026-01-01', 'created_by' => $this->owner->id]);
    DoctorCompensation::create(['user_id' => $this->doctor->id, 'scheme' => 'percentage', 'percentage' => 3000, 'effective_from' => '2026-11-01', 'created_by' => $this->owner->id]);
    doneItem($this->doctor, $this->filling, '2026-10-15 10:00');
    doneItem($this->doctor, $this->filling, '2026-11-15 10:00');

    actingInBranch($this->owner)->getJson("/api/earnings/{$this->doctor->id}?month=2026-10")->assertJsonPath('totals.earned', 10000);
    actingInBranch($this->owner)->getJson("/api/earnings/{$this->doctor->id}?month=2026-11")->assertJsonPath('totals.earned', 15000);
});

it('hides center profit from the admin and lets doctors see only their own month', function () {
    DoctorCompensation::create(['user_id' => $this->doctor->id, 'scheme' => 'percentage', 'percentage' => 2000, 'effective_from' => '2026-01-01', 'created_by' => $this->owner->id]);
    doneItem($this->doctor, $this->filling, '2026-11-05 10:00');

    actingInBranch(manager('admin'))->getJson("/api/earnings/{$this->doctor->id}?month=2026-11")
        ->assertOk()->assertJsonMissingPath('totals.center_profit')->assertJsonMissingPath('rows.0.center_share');
    actingInBranch($this->doctor)->getJson("/api/earnings/{$this->doctor->id}?month=2026-11")->assertOk()->assertJsonPath('totals.earned', 10000);
    actingInBranch($this->doctor)->getJson('/api/earnings/'.makeUser('doctor')->id.'?month=2026-11')->assertForbidden();
    actingInBranch($this->doctor)->getJson('/api/earnings?month=2026-11')->assertForbidden();
});

it('records payouts up to what is owed', function () {
    DoctorCompensation::create(['user_id' => $this->doctor->id, 'scheme' => 'percentage', 'percentage' => 2000, 'effective_from' => '2026-01-01', 'created_by' => $this->owner->id]);
    doneItem($this->doctor, $this->filling, '2026-11-05 10:00');

    actingInBranch($this->owner)->postJson("/api/earnings/{$this->doctor->id}/payouts", ['month' => '2026-11', 'amount' => 20000, 'method' => 'cash'])->assertJsonValidationErrors('amount');
    actingInBranch($this->owner)->postJson("/api/earnings/{$this->doctor->id}/payouts", ['month' => '2026-11', 'amount' => 6000, 'method' => 'cash'])->assertCreated();
    actingInBranch($this->owner)->getJson("/api/earnings/{$this->doctor->id}?month=2026-11")->assertJsonPath('totals.remaining', 4000);
});

it('creates an installment plan that unlocks the work and collects dues into the ledger', function () {
    $reception = makeUser('reception', ['MN']);
    $patient = makePatient();
    $item = TreatmentItem::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'procedure_id' => $this->crown->id, 'tooth' => 21, 'price' => 100000, 'diagnosed_by' => $this->doctor->id, 'diagnosed_at' => now()]);

    $plan = actingInBranch($reception)->postJson("/api/patients/{$patient->id}/installment-plans", [
        'item_ids' => [$item->id], 'count' => 3, 'first_due_on' => '2026-12-01', 'down_payment' => 10000,
    ])->assertCreated()->json();
    expect(collect($plan['installments'])->pluck('amount')->all())->toBe([10000, 30000, 30000, 30000])
        ->and(collect($plan['installments'])->pluck('due_on')->map(fn ($d) => substr($d, 0, 10))->all())->toBe(['2026-11-20', '2026-12-01', '2027-01-01', '2027-02-01']);
    expect($item->fresh()->payment_exception_reason)->toContain((string) $plan['id']);

    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item->id}/complete")->assertOk();

    actingInBranch($reception)->postJson("/api/patients/{$patient->id}/installment-plans", ['item_ids' => [$item->id], 'count' => 2, 'first_due_on' => '2026-12-01'])
        ->assertJsonValidationErrors('item_ids');

    foreach ($plan['installments'] as $inst) {
        actingInBranch($reception)->postJson("/api/installments/{$inst['id']}/collect", ['method' => 'cash'])->assertOk();
    }
    actingInBranch($reception)->postJson("/api/installments/{$plan['installments'][0]['id']}/collect", ['method' => 'cash'])->assertStatus(422);
    actingInBranch($reception)->getJson("/api/patients/{$patient->id}/ledger")->assertJsonPath('account.balance', 0);
    actingInBranch($reception)->getJson("/api/patients/{$patient->id}/installment-plans")->assertJsonPath('0.status', 'completed');
});

it('lists the month expected collection and every overdue installment', function () {
    $reception = makeUser('reception', ['MN']);
    $patient = makePatient();
    $item = TreatmentItem::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'procedure_id' => $this->filling->id, 'tooth' => 11, 'price' => 60000, 'diagnosed_by' => $this->doctor->id, 'diagnosed_at' => now()]);
    actingInBranch($reception)->postJson("/api/patients/{$patient->id}/installment-plans", ['item_ids' => [$item->id], 'count' => 2, 'first_due_on' => '2026-11-25'])->assertCreated();

    Carbon::setTestNow('2027-01-05 09:00');
    actingInBranch($reception)->getJson('/api/installments/overview?month=2027-01')
        ->assertJsonPath('expected', 0)
        ->assertJsonCount(2, 'overdue');
    actingInBranch($reception)->getJson('/api/installments/overview?month=2026-12')->assertJsonPath('expected', 30000)->assertJsonPath('collected', 0);
});

it('tracks a lab case sent → received → delivered and flags it overdue', function () {
    $reception = makeUser('reception', ['MN']);
    $case = actingInBranch($reception)->postJson('/api/patients/'.makePatient()->id.'/lab-cases', [
        'lab_id' => $this->lab->id, 'doctor_id' => $this->doctor->id, 'description' => 'طقم جزئي', 'cost' => 150000, 'due_on' => '2026-11-22',
    ])->assertCreated()->assertJsonPath('status', 'sent')->assertJsonPath('overdue', false)->json();

    actingInBranch($reception)->postJson('/api/patients/'.makePatient()->id.'/lab-cases', ['lab_id' => $this->lab->id, 'doctor_id' => $this->doctor->id, 'description' => 'x'])
        ->assertJsonValidationErrors('cost');

    Carbon::setTestNow('2026-11-25 09:00');
    actingInBranch($reception)->getJson('/api/lab-cases?status=sent')->assertJsonPath('0.overdue', true);

    actingInBranch($reception)->patchJson("/api/lab-cases/{$case['id']}", ['status' => 'delivered'])->assertStatus(422);
    actingInBranch($reception)->patchJson("/api/lab-cases/{$case['id']}", ['status' => 'received'])->assertOk()->assertJsonPath('received_on', '2026-11-25T00:00:00.000000Z');
    actingInBranch($reception)->patchJson("/api/lab-cases/{$case['id']}", ['status' => 'delivered'])->assertOk()->assertJsonPath('status', 'delivered');
});

it('records branch expenses, voids one, and exports the month', function () {
    $admin = manager('admin');
    actingInBranch($admin)->postJson('/api/expenses', ['category' => 'rent', 'amount' => 1500000, 'spent_on' => '2026-11-01', 'method' => 'transfer', 'payee' => 'المالك'])->assertCreated();
    $wrong = actingInBranch($admin)->postJson('/api/expenses', ['category' => 'marketing', 'amount' => 300000, 'spent_on' => '2026-11-10', 'method' => 'card'])->json();
    actingInBranch($admin)->postJson('/api/expenses', ['category' => 'utilities', 'amount' => 80000, 'spent_on' => '2026-11-12', 'method' => 'cash'])->assertCreated();
    actingInBranch($admin)->postJson("/api/expenses/{$wrong['id']}/void", ['reason' => 'اتسجل مرتين'])->assertOk();
    actingInBranch($admin, 'MS')->postJson('/api/expenses', ['category' => 'rent', 'amount' => 999900, 'spent_on' => '2026-11-01', 'method' => 'cash'])->assertCreated();

    actingInBranch($admin)->getJson('/api/expenses?month=2026-11')
        ->assertJsonPath('total', 1580000)
        ->assertJsonPath('by_category.rent', 1500000)
        ->assertJsonPath('by_category.marketing', 0)
        ->assertJsonCount(3, 'expenses');

    $csv = actingInBranch($admin)->get('/api/expenses/export?month=2026-11')->assertOk()->streamedContent();
    expect($csv)->toStartWith("\xEF\xBB\xBF")->toContain('إيجار')->toContain('15000.00')->toContain('ملغي: اتسجل مرتين')->toContain('تحويل بنكي');

    actingInBranch(makeUser('reception'))->getJson('/api/expenses')->assertForbidden();
});
