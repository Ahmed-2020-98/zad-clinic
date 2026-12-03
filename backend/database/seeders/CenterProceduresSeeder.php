<?php

namespace Database\Seeders;

use App\Models\Procedure;
use Illuminate\Database\Seeder;

/**
 * Procedures with the center's real prices, for every environment including production. Prices come
 * from the center's own invoices; the rest of the catalogue is added from Settings as they send it.
 */
class CenterProceduresSeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            // name_ar, name_en, category, scope, EGP, requires_lab
            ['علاج جذور', 'Root canal treatment', 'endodontic', 'tooth', 1800, false],
            ['تركيبات زيركون مالتي لير', 'Multilayer zirconia crown', 'prosthodontic', 'tooth', 3300, true],
        ] as [$ar, $en, $category, $scope, $egp, $lab]) {
            Procedure::updateOrCreate(['name_ar' => $ar], [
                'name_en' => $en, 'category' => $category, 'scope' => $scope, 'price' => $egp * 100, 'requires_lab' => $lab,
            ]);
        }
    }
}
