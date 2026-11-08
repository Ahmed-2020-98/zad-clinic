<?php

use App\Models\Appointment;
use App\Models\Clinic;
use App\Models\InventoryItem;
use App\Models\Procedure;
use App\Models\Store;
use App\Models\User;
use App\Services\Inventory;

function storeOf(string $type, string $branch = 'MN', ?int $clinicId = null): Store
{
    return Store::where('branch_id', branch($branch)->id)->where('type', $type)->when($clinicId, fn ($q) => $q->where('clinic_id', $clinicId))->firstOrFail();
}

function qtyIn(Store $store, InventoryItem $item): float
{
    return Inventory::onHand($store->id, $item->id) / 10000;
}

beforeEach(function () {
    $this->admin = makeUser('admin', ['MN', 'MS']);
    $this->admin->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    $this->assistant = makeUser('assistant', ['MN']);
    $this->doctor = makeUser('doctor', ['MN']);
    $this->clinic = Clinic::where('branch_id', branch('MN')->id)->orderBy('id')->first();
    $this->syringe = InventoryItem::create(['name' => 'سرنجة حشو عصب', 'unit' => 'سرنجة']);
    $this->rootCanal = Procedure::create(['name_ar' => 'حشو عصب', 'name_en' => 'RCT', 'category' => 'endodontic', 'scope' => 'tooth', 'price' => 0]);
});

it('gives every branch a main, a sub and one consumable store per clinic', function () {
    expect(Store::where('branch_id', branch('MN')->id)->where('type', 'consumable')->count())->toBe(4)
        ->and(storeOf('consumable', 'MN', $this->clinic->id)->parent_id)->toBe(storeOf('sub')->id)
        ->and(storeOf('sub')->parent_id)->toBe(storeOf('main')->id);

    actingInBranch($this->admin)->postJson('/api/settings/branches/'.branch('MS')->id.'/clinics', ['name' => 'عيادة 9'])->assertCreated();
    expect(Store::where('branch_id', branch('MS')->id)->where('type', 'consumable')->count())->toBe(4);
});

it('deducts one syringe for four root canals (P5 acceptance)', function () {
    actingInBranch($this->admin)->putJson("/api/procedures/{$this->rootCanal->id}/components", [
        'components' => [['item_id' => $this->syringe->id, 'quantity' => 0.25]],
    ])->assertOk()->assertJsonPath('0.quantity', 0.25);

    actingInBranch($this->admin)->postJson('/api/inventory/receive', ['item_id' => $this->syringe->id, 'quantity' => 10, 'unit_cost' => 12000])->assertCreated();
    $consumable = storeOf('consumable', 'MN', $this->clinic->id);
    actingInBranch($this->assistant)->postJson('/api/inventory/transfer', [
        'from_store_id' => storeOf('main')->id, 'to_store_id' => storeOf('sub')->id, 'lines' => [['item_id' => $this->syringe->id, 'quantity' => 4]],
    ])->assertCreated();
    actingInBranch($this->assistant)->postJson('/api/inventory/transfer', [
        'from_store_id' => storeOf('sub')->id, 'to_store_id' => $consumable->id, 'lines' => [['item_id' => $this->syringe->id, 'quantity' => 2]],
    ])->assertCreated();

    for ($i = 0; $i < 4; $i++) {
        $patient = makePatient();
        $appointment = Appointment::create(['branch_id' => branch('MN')->id, 'clinic_id' => $this->clinic->id, 'doctor_id' => $this->doctor->id, 'patient_id' => $patient->id, 'starts_at' => now(), 'ends_at' => now()->addMinutes(30)]);
        actingInBranch($this->assistant)->postJson("/api/appointments/{$appointment->id}/check-in"); // assistant lacks visits.manage
        actingInBranch(makeUser('reception'))->postJson("/api/appointments/{$appointment->id}/check-in")->assertCreated();
        $item = actingInBranch($this->doctor)->postJson("/api/patients/{$patient->id}/treatment", ['procedure_id' => $this->rootCanal->id, 'teeth' => [36]])->json('0');
        actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")->assertOk();
    }

    expect(qtyIn($consumable, $this->syringe))->toBe(1.0)       // 2 − 4 × 0.25
        ->and(qtyIn(storeOf('sub'), $this->syringe))->toBe(2.0)
        ->and(qtyIn(storeOf('main'), $this->syringe))->toBe(6.0);
});

it('refills the consumable store from sub up to par, and sub from main', function () {
    actingInBranch($this->admin)->postJson('/api/inventory/receive', ['item_id' => $this->syringe->id, 'quantity' => 20, 'unit_cost' => 12000])->assertCreated();
    $consumable = storeOf('consumable', 'MN', $this->clinic->id);
    actingInBranch($this->admin)->putJson("/api/inventory/stores/{$consumable->id}/levels", ['levels' => [['item_id' => $this->syringe->id, 'min' => 1, 'par' => 3]]])->assertOk();
    actingInBranch($this->admin)->putJson('/api/inventory/stores/'.storeOf('sub')->id.'/levels', ['levels' => [['item_id' => $this->syringe->id, 'min' => 5, 'par' => 10]]])->assertOk();

    actingInBranch($this->assistant)->postJson('/api/inventory/stores/'.storeOf('sub')->id.'/refill')->assertOk();
    expect(qtyIn(storeOf('sub'), $this->syringe))->toBe(10.0);

    actingInBranch($this->assistant)->getJson("/api/inventory/stores/{$consumable->id}/refill")->assertJsonPath('0.qty', 3);
    actingInBranch($this->assistant)->postJson("/api/inventory/stores/{$consumable->id}/refill")->assertOk()->assertJsonCount(0);
    expect(qtyIn($consumable, $this->syringe))->toBe(3.0)->and(qtyIn(storeOf('sub'), $this->syringe))->toBe(7.0);

    actingInBranch($this->admin)->getJson('/api/inventory/stores')
        ->assertJsonPath('stores.0.stock.0.qty', 10)
        ->assertJsonPath('stores.0.stock.0.low', false);
});

it('refuses to transfer more than a store holds, and keeps branches apart', function () {
    actingInBranch($this->admin)->postJson('/api/inventory/receive', ['item_id' => $this->syringe->id, 'quantity' => 1, 'unit_cost' => 12000]);
    actingInBranch($this->assistant)->postJson('/api/inventory/transfer', [
        'from_store_id' => storeOf('main')->id, 'to_store_id' => storeOf('sub')->id, 'lines' => [['item_id' => $this->syringe->id, 'quantity' => 2]],
    ])->assertJsonValidationErrors('qty');
    expect(qtyIn(storeOf('main'), $this->syringe))->toBe(1.0);

    actingInBranch($this->assistant)->postJson('/api/inventory/transfer', [
        'from_store_id' => storeOf('main')->id, 'to_store_id' => storeOf('main', 'MS')->id, 'lines' => [['item_id' => $this->syringe->id, 'quantity' => 1]],
    ])->assertForbidden();
    actingInBranch($this->admin)->postJson('/api/inventory/transfer', [
        'from_store_id' => storeOf('main')->id, 'to_store_id' => storeOf('main', 'MS')->id, 'lines' => [['item_id' => $this->syringe->id, 'quantity' => 1]],
    ])->assertCreated();
    expect(qtyIn(storeOf('main', 'MS'), $this->syringe))->toBe(1.0);
});

it('values stock at each batch cost, FIFO (Zakat basis)', function () {
    actingInBranch($this->admin)->postJson('/api/inventory/receive', ['item_id' => $this->syringe->id, 'quantity' => 2, 'unit_cost' => 10000])->assertCreated();
    actingInBranch($this->admin)->postJson('/api/inventory/receive', ['item_id' => $this->syringe->id, 'quantity' => 2, 'unit_cost' => 16000])->assertCreated();
    actingInBranch($this->admin)->getJson('/api/inventory/valuation')->assertJsonPath('total', 52000);

    // Removing 3 takes both cheap ones first, then one at 160 EGP: one at 160 EGP stays.
    actingInBranch($this->admin)->postJson('/api/inventory/adjust', ['store_id' => storeOf('main')->id, 'item_id' => $this->syringe->id, 'quantity' => -3, 'reason' => 'جرد'])->assertCreated();
    actingInBranch($this->admin)->getJson('/api/inventory/valuation')->assertJsonPath('total', 16000)->assertJsonPath('items.0.quantity', 1);

    actingInBranch($this->admin)->postJson('/api/inventory/adjust', ['store_id' => storeOf('main')->id, 'item_id' => $this->syringe->id, 'quantity' => 1, 'reason' => 'لقينا واحدة'])
        ->assertJsonValidationErrors('unit_cost');
});

it('records a shortage instead of blocking the procedure', function () {
    actingInBranch($this->admin)->putJson("/api/procedures/{$this->rootCanal->id}/components", ['components' => [['item_id' => $this->syringe->id, 'quantity' => 0.25]]]);
    $patient = makePatient();
    $item = actingInBranch($this->doctor)->postJson("/api/patients/{$patient->id}/treatment", ['procedure_id' => $this->rootCanal->id, 'teeth' => [36]])->json('0');

    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")->assertOk();
    expect(qtyIn(storeOf('sub'), $this->syringe))->toBe(-0.25);
});

it('suggests and receives a purchase order into the main store', function () {
    actingInBranch($this->admin)->putJson('/api/inventory/stores/'.storeOf('main')->id.'/levels', ['levels' => [['item_id' => $this->syringe->id, 'min' => 5, 'par' => 20]]])->assertOk();
    actingInBranch($this->admin)->getJson('/api/purchase-orders/suggestions')->assertJsonPath('0.quantity', 20);

    $po = actingInBranch($this->admin)->postJson('/api/purchase-orders', ['supplier' => 'مورد', 'lines' => [['item_id' => $this->syringe->id, 'quantity' => 20, 'unit_cost' => 11500]]])
        ->assertCreated()->assertJsonPath('total', 230000)->json();
    actingInBranch($this->admin)->postJson("/api/purchase-orders/{$po['id']}/receive")->assertStatus(422);
    actingInBranch($this->admin)->postJson("/api/purchase-orders/{$po['id']}/order")->assertOk();
    actingInBranch($this->admin)->postJson("/api/purchase-orders/{$po['id']}/receive")->assertOk()->assertJsonPath('status', 'received');

    expect(qtyIn(storeOf('main'), $this->syringe))->toBe(20.0);
    actingInBranch($this->admin)->getJson('/api/purchase-orders/suggestions')->assertJsonCount(0);
    actingInBranch($this->assistant)->getJson('/api/purchase-orders')->assertForbidden();
});

it('settles a shortage from the next stock in, so the value stays exact', function () {
    actingInBranch($this->admin)->putJson("/api/procedures/{$this->rootCanal->id}/components", ['components' => [['item_id' => $this->syringe->id, 'quantity' => 1]]]);
    $patient = makePatient();
    $item = actingInBranch($this->doctor)->postJson("/api/patients/{$patient->id}/treatment", ['procedure_id' => $this->rootCanal->id, 'teeth' => [36]])->json('0');
    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$item['id']}/complete")->assertOk();
    expect(qtyIn(storeOf('sub'), $this->syringe))->toBe(-1.0);

    actingInBranch($this->admin)->postJson('/api/inventory/receive', ['item_id' => $this->syringe->id, 'quantity' => 3, 'unit_cost' => 10000])->assertCreated();
    actingInBranch($this->admin)->postJson('/api/inventory/transfer', [
        'from_store_id' => storeOf('main')->id, 'to_store_id' => storeOf('sub')->id, 'lines' => [['item_id' => $this->syringe->id, 'quantity' => 3]],
    ])->assertCreated();

    // 3 in − 1 owed = 2 left, valued at 2 × 100 EGP (not 3 × 100).
    expect(qtyIn(storeOf('sub'), $this->syringe))->toBe(2.0);
    actingInBranch($this->admin)->getJson('/api/inventory/valuation')->assertJsonPath('total', 20000)->assertJsonPath('items.0.quantity', 2);
});
