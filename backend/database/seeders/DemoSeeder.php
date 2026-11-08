<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Development and demo data only. Every account uses the password "password".
 */
class DemoSeeder extends Seeder
{
    public function run(): void
    {
        $mn = Branch::where('code', 'MN')->first();
        $ms = Branch::where('code', 'MS')->first();

        $make = function (string $name, string $phone, string $role, array $branches) {
            $user = User::updateOrCreate(['phone' => $phone], [
                'name' => $name, 'email' => "{$role}.{$phone}@zad.test", 'password' => 'password',
            ]);
            $user->syncRoles([$role]);
            $user->branches()->sync(collect($branches)->pluck('id'));

            return $user;
        };

        $make('د. محمد عبدالغني', '01000000001', 'owner', [$mn, $ms]);
        $make('أدمن المركز', '01000000002', 'admin', [$mn, $ms]);
        $make('د. أحمد سمير', '01000000003', 'doctor', [$mn, $ms]);
        $make('د. سارة علي', '01000000004', 'doctor', [$mn]);
        $make('استقبال منية النصر', '01000000005', 'reception', [$mn]);
        $make('استقبال المنصورة', '01000000006', 'reception', [$ms]);
        $make('مساعدة منية النصر', '01000000007', 'assistant', [$mn]);

        $patients = [
            ['full_name' => 'محمود أحمد محمد السيد', 'birth_year' => 1988, 'gender' => 'male', 'phone' => '01112345678', 'referral_source' => 'facebook', 'allergies' => ['Penicillin']],
            ['full_name' => 'منى إبراهيم عبدالله حسن', 'birth_year' => 1995, 'gender' => 'female', 'phone' => '01223456789', 'referral_source' => 'friend', 'chronic_diseases' => ['ضغط']],
            ['full_name' => 'يوسف خالد محمود علي', 'birth_year' => 2014, 'gender' => 'male', 'phone' => '01034567890', 'referral_source' => 'google'],
        ];
        foreach ($patients as $p) {
            Patient::firstOrCreate(['phone' => $p['phone']], $p);
        }
    }
}
