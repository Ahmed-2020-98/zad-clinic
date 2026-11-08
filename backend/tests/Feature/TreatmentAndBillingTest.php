<?php

use App\Models\Procedure;
use App\Models\TreatmentItem;

beforeEach(function () {
    $this->doctor = makeUser('doctor', ['MN']);
    $this->reception = makeUser('reception', ['MN']);
    $this->patient = makePatient();
    $proc = fn ($name, $scope, $egp) => Procedure::create(['name_ar' => $name, 'name_en' => $name, 'category' => 'restorative', 'scope' => $scope, 'price' => $egp * 100]);
    $this->filling = $proc('حشو', 'surface', 800);
    $this->rootCanal = $proc('عصب', 'tooth', 1500);
    $this->crown = $proc('تاج', 'tooth', 4000);
    $this->whitening = $proc('تبييض', 'mouth', 3000);
});

function diagnose(array $body)
{
    return actingInBranch(test()->doctor)->postJson('/api/patients/'.test()->patient->id.'/treatment', $body);
}

it('diagnoses 4 procedures and reorders them (P3 acceptance)', function () {
    diagnose(['procedure_id' => $this->filling->id, 'teeth' => [16, 26], 'surfaces' => 'MOD'])->assertCreated()->assertJsonCount(2);
    diagnose(['procedure_id' => $this->rootCanal->id, 'teeth' => [36]])->assertCreated();
    diagnose(['procedure_id' => $this->whitening->id])->assertCreated()->assertJsonPath('0.tooth', null);

    $plan = actingInBranch($this->doctor)->getJson("/api/patients/{$this->patient->id}/treatment")->assertOk()->json('items');
    expect(collect($plan)->pluck('position')->all())->toBe([1, 2, 3, 4]);

    $reversed = array_reverse(collect($plan)->pluck('id')->all());
    $after = actingInBranch($this->doctor)->postJson("/api/patients/{$this->patient->id}/treatment/reorder", ['ids' => $reversed])->assertOk()->json('items');
    expect(collect($after)->pluck('id')->all())->toBe($reversed);

    actingInBranch($this->doctor)->postJson("/api/patients/{$this->patient->id}/treatment/reorder", ['ids' => array_slice($reversed, 1)])
        ->assertJsonValidationErrors('ids');
});

it('validates teeth, surfaces and the price snapshot', function () {
    diagnose(['procedure_id' => $this->rootCanal->id, 'teeth' => [19]])->assertJsonValidationErrors('teeth');
    diagnose(['procedure_id' => $this->rootCanal->id, 'teeth' => [55]])->assertCreated();
    diagnose(['procedure_id' => $this->filling->id, 'teeth' => [11]])->assertJsonValidationErrors('surfaces');
    diagnose(['procedure_id' => $this->crown->id])->assertJsonValidationErrors('teeth');

    $this->crown->update(['price' => 999900]);
    $item = diagnose(['procedure_id' => $this->crown->id, 'teeth' => [21]])->json('0');
    expect($item['price'])->toBe(999900);
    $this->crown->update(['price' => 500000]);
    expect(TreatmentItem::find($item['id'])->price)->toBe(999900);
});

it('refuses to do unpaid work, then completes after payment (pay before service)', function () {
    $item = diagnose(['procedure_id' => $this->rootCanal->id, 'teeth' => [36]])->json('0');

    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")
        ->assertStatus(422)
        ->assertJsonPath('code', 'payment_required')
        ->assertJsonPath('due', 150000);

    actingInBranch($this->reception)->postJson("/api/patients/{$this->patient->id}/payments", ['amount' => 100000, 'method' => 'cash'])
        ->assertCreated()->assertJsonPath('account.credit', 100000);
    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")->assertJsonPath('due', 50000);

    actingInBranch($this->reception)->postJson("/api/patients/{$this->patient->id}/payments", ['amount' => 50000, 'method' => 'instapay', 'reference' => 'TX-1'])->assertCreated();
    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")
        ->assertOk()
        ->assertJsonPath('item.status', 'completed')
        ->assertJsonPath('item.performed_by.id', $this->doctor->id)
        ->assertJsonPath('account.balance', 0);
});

it('lets reception approve an exception with a reason, never the doctor', function () {
    $item = diagnose(['procedure_id' => $this->crown->id, 'teeth' => [11]])->json('0');

    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/payment-exception", ['reason' => 'قريب الدكتور'])->assertForbidden();
    actingInBranch($this->reception)->postJson("/api/treatment-items/{$item['id']}/payment-exception", ['reason' => ''])->assertJsonValidationErrors('reason');
    actingInBranch($this->reception)->postJson("/api/treatment-items/{$item['id']}/payment-exception", ['reason' => 'قسط متفق عليه'])
        ->assertOk()->assertJsonPath('exception_by.id', $this->reception->id);

    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")
        ->assertOk()->assertJsonPath('account.balance', 400000);

    $this->assertDatabaseHas('activity_log', ['log_name' => 'treatment', 'subject_id' => $item['id']]);
});

it('keeps the balance equal to the statement after discounts, refunds and a void (P3 acceptance)', function () {
    $admin = makeUser('admin', ['MN']);
    $admin->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    $item = diagnose(['procedure_id' => $this->crown->id, 'teeth' => [11]])->json('0');
    $pid = $this->patient->id;

    actingInBranch($this->reception)->postJson("/api/patients/{$pid}/discounts", ['amount' => 10000, 'notes' => 'x'])->assertForbidden();
    actingInBranch($admin)->postJson("/api/patients/{$pid}/discounts", ['amount' => 50000000, 'notes' => 'كبير'])->assertJsonValidationErrors('amount');
    actingInBranch($admin)->postJson("/api/patients/{$pid}/discounts", ['amount' => 50000, 'notes' => 'خصم عميل قديم', 'treatment_item_id' => $item['id']])->assertCreated();

    $wrong = actingInBranch($this->reception)->postJson("/api/patients/{$pid}/payments", ['amount' => 900000, 'method' => 'cash'])->json('entry');
    actingInBranch($admin)->postJson("/api/ledger/{$wrong['id']}/void", ['reason' => 'مبلغ غلط'])->assertOk();
    actingInBranch($this->reception)->postJson("/api/patients/{$pid}/payments", ['amount' => 400000, 'method' => 'card'])->assertCreated();

    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")->assertOk();
    actingInBranch($admin)->postJson("/api/patients/{$pid}/refunds", ['amount' => 60000, 'method' => 'cash', 'notes' => 'باقي'])->assertJsonValidationErrors('amount');
    actingInBranch($admin)->postJson("/api/patients/{$pid}/refunds", ['amount' => 50000, 'method' => 'cash', 'notes' => 'باقي الرصيد'])->assertCreated();

    $ledger = actingInBranch($this->reception)->getJson("/api/patients/{$pid}/ledger")->assertOk()->json();
    // charge 4000 − discount 500 − payment 4000 + refund 500 = 0, voided 9000 ignored
    expect($ledger['account']['balance'])->toBe(0)
        ->and(collect($ledger['entries'])->last()['running_balance'])->toBe($ledger['account']['balance'])
        ->and(collect($ledger['entries'])->firstWhere('id', $wrong['id'])['void_reason'])->toBe('مبلغ غلط');

    actingInBranch($admin)->postJson('/api/ledger/'.collect($ledger['entries'])->firstWhere('type', 'charge')['id'].'/void', ['reason' => 'x'])->assertStatus(422);
});

it('sums the branch cash box by payment method', function () {
    $pid = $this->patient->id;
    actingInBranch($this->reception)->postJson("/api/patients/{$pid}/payments", ['amount' => 30000, 'method' => 'cash'])->assertCreated();
    actingInBranch($this->reception)->postJson("/api/patients/{$pid}/payments", ['amount' => 20000, 'method' => 'instapay'])->assertCreated();
    actingInBranch(makeUser('reception', ['MS']), 'MS')->postJson("/api/patients/{$pid}/payments", ['amount' => 99900, 'method' => 'cash'])->assertCreated();

    actingInBranch($this->reception)->getJson('/api/cashbox')
        ->assertOk()
        ->assertJsonPath('by_method.cash', 30000)
        ->assertJsonPath('by_method.instapay', 20000)
        ->assertJsonPath('net', 50000);
    actingInBranch($this->doctor)->getJson('/api/cashbox')->assertForbidden();
});
