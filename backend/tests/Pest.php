<?php

use App\Models\Branch;
use App\Models\Patient;
use App\Models\User;
use Database\Seeders\BranchSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

pest()->extend(TestCase::class)
    ->use(RefreshDatabase::class)
    ->beforeEach(function () {
        $this->seed([RolesAndPermissionsSeeder::class, BranchSeeder::class]);
    })
    ->in('Feature');

function branch(string $code): Branch
{
    return Branch::where('code', $code)->firstOrFail();
}

function makeUser(string $role, array $branchCodes = ['MN'], array $attributes = []): User
{
    $user = User::factory()->create($attributes);
    $user->assignRole($role);
    $user->branches()->sync(Branch::whereIn('code', $branchCodes)->pluck('id'));

    return $user;
}

/** Authenticate as a user and send requests in the given branch. */
function actingInBranch(User $user, string $branchCode = 'MN'): TestCase
{
    app('auth')->forgetGuards();

    return test()->actingAs($user, 'web')->withHeader('X-Branch-Id', (string) branch($branchCode)->id);
}

function makePatient(array $attributes = []): Patient
{
    return Patient::create($attributes + ['full_name' => 'مريض تجريبي رباعي', 'phone' => '0111'.random_int(1000000, 9999999)]);
}
