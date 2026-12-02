<?php

use App\Models\Branch;
use App\Models\User;
use Database\Seeders\BranchSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Support\Facades\Hash;

beforeEach(function () {
    $this->seed([RolesAndPermissionsSeeder::class, BranchSeeder::class]);
});

function createOwner($test, string $phone, string $password = 'secret-pass', string $again = 'secret-pass', array $options = [])
{
    return $test->artisan('users:create-owner', $options)
        ->expectsQuestion('Full name', 'د. محمد')
        ->expectsQuestion('Mobile (used to sign in)', $phone)
        ->expectsQuestion('Email (optional)', '')
        ->expectsQuestion('Password (at least 8 characters)', $password)
        ->expectsQuestion('Password again', $again);
}

it('creates the owner with every branch on a clean installation', function () {
    createOwner($this, '01011112222')->assertSuccessful();

    $owner = User::where('phone', '01011112222')->firstOrFail();
    expect($owner->hasRole('owner'))->toBeTrue()
        ->and($owner->branches()->count())->toBe(Branch::count())
        ->and(Hash::check('secret-pass', $owner->password))->toBeTrue();
});

it('refuses a second owner unless forced', function () {
    createOwner($this, '01011112222')->assertSuccessful();

    $this->artisan('users:create-owner')->assertFailed();
    createOwner($this, '01033334444', options: ['--force' => true])->assertSuccessful();

    expect(User::role('owner')->count())->toBe(2);
});

it('rejects a mismatched password and creates nobody', function () {
    createOwner($this, '01011112222', again: 'different-pass')->assertFailed();

    expect(User::count())->toBe(0);
});
