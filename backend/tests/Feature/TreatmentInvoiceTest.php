<?php

use App\Models\Procedure;
use App\Models\TreatmentItem;

beforeEach(function () {
    $this->doctor = makeUser('doctor', ['MN'], ['name' => 'د. محمد', 'credentials' => "أخصائي تقويم الأسنان والفكين\nجامعة ادنبرة - انجلترا"]);
    $this->patient = makePatient();
    $this->rootCanal = Procedure::create(['name_ar' => 'علاج جذور', 'name_en' => 'Root canal', 'category' => 'endodontic', 'scope' => 'tooth', 'price' => 180_000]);
    $this->zircon = Procedure::create(['name_ar' => 'تركيبات زيركون مالتي لير', 'name_en' => 'Zirconia', 'category' => 'prosthodontic', 'scope' => 'tooth', 'price' => 330_000]);
    foreach ([$this->rootCanal, $this->zircon] as $p) {
        actingInBranch($this->doctor)->postJson("/api/patients/{$this->patient->id}/treatment", ['procedure_id' => $p->id, 'teeth' => [17, 16]])->assertCreated();
    }
});

it('prints the handwritten invoice: four lines, 10,200 and the total in words', function () {
    $invoice = actingInBranch($this->doctor)->getJson("/api/patients/{$this->patient->id}/treatment/invoice?kind=planned")->assertOk()->json();

    expect($invoice['items'])->toHaveCount(4)
        ->and(collect($invoice['items'])->pluck('tooth')->all())->toBe([17, 16, 17, 16])
        ->and($invoice['total'])->toBe(1_020_000)
        ->and($invoice['total_words'])->toBe('عشرة آلاف ومائتان جنيه مصري فقط لا غير')
        ->and($invoice['doctor']['credentials'])->toContain('جامعة ادنبرة')
        ->and($invoice['branch']['name_ar'])->not->toBeEmpty();
});

it('lists only completed work on the done invoice', function () {
    TreatmentItem::where('patient_id', $this->patient->id)->where('tooth', 17)->update(['status' => 'completed', 'performed_by' => $this->doctor->id, 'performed_at' => now()]);

    $invoice = actingInBranch($this->doctor)->getJson("/api/patients/{$this->patient->id}/treatment/invoice?kind=done")->assertOk()->json();

    expect($invoice['items'])->toHaveCount(2)
        ->and($invoice['total'])->toBe(510_000)
        ->and($invoice['doctor']['name'])->toBe('د. محمد');
    actingInBranch($this->doctor)->getJson("/api/patients/{$this->patient->id}/treatment/invoice?kind=other")->assertJsonValidationErrors('kind');
});
