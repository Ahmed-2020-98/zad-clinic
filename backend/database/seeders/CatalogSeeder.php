<?php

namespace Database\Seeders;

use App\Models\Drug;
use App\Models\PrescriptionTemplate;
use Illuminate\Database\Seeder;

/** Starter drug list and the surgery prescription template; the center replaces these with its own list. */
class CatalogSeeder extends Seeder
{
    public function run(): void
    {
        $drugs = [
            ['name' => 'Amoxicillin 500mg', 'form' => 'capsule', 'default_dose' => '1 كبسولة', 'default_frequency' => 'كل 8 ساعات', 'default_duration' => '5 أيام', 'default_instructions' => 'بعد الأكل'],
            ['name' => 'Augmentin 1g', 'form' => 'tablet', 'default_dose' => '1 قرص', 'default_frequency' => 'كل 12 ساعة', 'default_duration' => '5 أيام', 'default_instructions' => 'بعد الأكل'],
            ['name' => 'Metronidazole 500mg', 'form' => 'tablet', 'default_dose' => '1 قرص', 'default_frequency' => 'كل 8 ساعات', 'default_duration' => '5 أيام', 'default_instructions' => 'بعد الأكل'],
            ['name' => 'Ibuprofen 400mg', 'form' => 'tablet', 'default_dose' => '1 قرص', 'default_frequency' => 'كل 8 ساعات عند اللزوم', 'default_duration' => '3 أيام', 'default_instructions' => 'بعد الأكل'],
            ['name' => 'Paracetamol 500mg', 'form' => 'tablet', 'default_dose' => '1–2 قرص', 'default_frequency' => 'كل 6 ساعات عند اللزوم', 'default_duration' => '3 أيام', 'default_instructions' => null],
            ['name' => 'Diclofenac Potassium 50mg', 'form' => 'tablet', 'default_dose' => '1 قرص', 'default_frequency' => 'كل 12 ساعة', 'default_duration' => '3 أيام', 'default_instructions' => 'بعد الأكل'],
            ['name' => 'Chlorhexidine 0.12% Mouthwash', 'form' => 'mouthwash', 'default_dose' => '15 مل', 'default_frequency' => 'مرتين يوميًا', 'default_duration' => '7 أيام', 'default_instructions' => 'مضمضة لمدة 30 ثانية ولا تبلع'],
        ];
        foreach ($drugs as $drug) {
            Drug::updateOrCreate(['name' => $drug['name']], $drug);
        }

        $pick = fn (string $name) => Drug::where('name', $name)->firstOrFail();
        $item = fn (Drug $d) => [
            'drug_id' => $d->id, 'drug_name' => $d->name, 'dose' => $d->default_dose,
            'frequency' => $d->default_frequency, 'duration' => $d->default_duration, 'instructions' => $d->default_instructions,
        ];

        PrescriptionTemplate::updateOrCreate(['name' => 'روشتة الجراحة'], ['items' => [
            $item($pick('Augmentin 1g')),
            $item($pick('Ibuprofen 400mg')),
            $item($pick('Chlorhexidine 0.12% Mouthwash')),
        ]]);
    }
}
