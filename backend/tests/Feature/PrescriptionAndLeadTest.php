<?php

use App\Models\Lead;
use Database\Seeders\CatalogSeeder;

it('issues a prescription from the surgery template with an edited dose', function () {
    $this->seed(CatalogSeeder::class);
    $doctor = makeUser('doctor', ['MN']);
    $patient = makePatient();

    $template = actingInBranch($doctor)->getJson('/api/prescription-templates')->assertOk()->json('0');
    expect($template['name'])->toBe('روشتة الجراحة');

    $items = $template['items'];
    $items[1]['dose'] = '2 قرص';

    actingInBranch($doctor)->postJson("/api/patients/{$patient->id}/prescriptions", ['items' => $items])
        ->assertCreated()
        ->assertJsonPath('doctor_id', $doctor->id)
        ->assertJsonCount(3, 'items')
        ->assertJsonPath('items.1.dose', '2 قرص');
});

it('reception cannot issue prescriptions', function () {
    actingInBranch(makeUser('reception'))->postJson('/api/patients/'.makePatient()->id.'/prescriptions', [
        'items' => [['drug_name' => 'X']],
    ])->assertForbidden();
});

it('turns a website booking request into a lead', function () {
    $this->postJson('/api/public/booking-requests', [
        'name' => 'هبة محمد', 'phone' => '01099998888', 'branch_code' => 'MS', 'service' => 'تقويم',
    ])->assertCreated();

    expect(Lead::first())->branch_id->toBe(branch('MS')->id)->source->toBe('website');

    actingInBranch(makeUser('reception', ['MS']), 'MS')->getJson('/api/leads')->assertJsonPath('data.0.name', 'هبة محمد');
});

it('drops bot submissions caught by the honeypot', function () {
    $this->postJson('/api/public/booking-requests', ['name' => 'bot', 'phone' => '01099998888', 'website' => 'spam'])
        ->assertUnprocessable();
});

it('warns about a possible duplicate patient by phone', function () {
    $existing = makePatient(['phone' => '01011112222']);
    $reception = makeUser('reception');

    actingInBranch($reception)->postJson('/api/patients', ['full_name' => 'نفس المريض محمد علي', 'phone' => '01011112222', 'phone_alt' => '01511112222'])
        ->assertStatus(409)
        ->assertJsonPath('code', 'possible_duplicate')
        ->assertJsonPath('matches.0.id', $existing->id);

    actingInBranch($reception)->postJson('/api/patients', ['full_name' => 'أخوه أحمد محمد علي', 'phone' => '01011112222', 'phone_alt' => '01511113333', 'confirm_duplicate' => true])
        ->assertCreated();
});

it('edits and deactivates drugs and templates', function () {
    $this->seed(CatalogSeeder::class);
    $doctor = makeUser('doctor');
    $drug = \App\Models\Drug::first();

    actingInBranch($doctor)->patchJson("/api/drugs/{$drug->id}", ['is_active' => false])->assertOk();
    expect(actingInBranch($doctor)->getJson('/api/drugs')->json())->not->toContain(fn ($d) => $d['id'] === $drug->id);
    actingInBranch($doctor)->getJson('/api/drugs/all')->assertOk()->assertJsonFragment(['id' => $drug->id]);

    $template = \App\Models\PrescriptionTemplate::first();
    actingInBranch($doctor)->patchJson("/api/prescription-templates/{$template->id}", ['name' => 'جراحة', 'items' => [['drug_name' => 'X']]])
        ->assertOk()->assertJsonPath('name', 'جراحة');
    actingInBranch($doctor)->deleteJson("/api/prescription-templates/{$template->id}")->assertOk();
});
