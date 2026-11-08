<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Store;
use Illuminate\Database\Seeder;

/** The two branches and seven clinics from the proposal. */
class BranchSeeder extends Seeder
{
    public function run(): void
    {
        $branches = [
            ['code' => 'MN', 'name_ar' => 'منية النصر', 'name_en' => 'Monyet El-Nasr', 'clinics' => 4],
            ['code' => 'MS', 'name_ar' => 'المنصورة', 'name_en' => 'Mansoura', 'clinics' => 3],
        ];

        foreach ($branches as $data) {
            $branch = Branch::updateOrCreate(['code' => $data['code']], collect($data)->except('clinics')->all());
            for ($i = 1; $i <= $data['clinics']; $i++) {
                $branch->clinics()->firstOrCreate(['name' => "عيادة {$i}"]);
            }
            Store::ensureForBranch($branch);
        }
    }
}
