<?php

use App\Models\User;

function owner(): User
{
    $owner = makeUser('owner', ['MN', 'MS']);
    $owner->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();

    return $owner;
}

function admin(): User
{
    $admin = makeUser('admin', ['MN', 'MS']);
    $admin->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();

    return $admin;
}

$newUser = fn (array $extra = []) => array_merge([
    'name' => 'موظفة جديدة', 'phone' => '01055550000', 'password' => 'secret-pass', 'role' => 'reception', 'branch_ids' => [],
], $extra);

it('lets the admin add a receptionist to a branch', function () use ($newUser) {
    actingInBranch(admin())->postJson('/api/users', $newUser(['branch_ids' => [branch('MS')->id]]))
        ->assertCreated()
        ->assertJsonPath('role', 'reception')
        ->assertJsonPath('branches.0.code', 'MS');

    $this->postJson('/api/auth/login', ['login' => '01055550000', 'password' => 'secret-pass'], ['Referer' => 'http://localhost:3000'])->assertOk();
});

it('only lets the owner create or change owners and admins', function () use ($newUser) {
    actingInBranch(admin())->postJson('/api/users', $newUser(['role' => 'admin']))->assertForbidden();
    actingInBranch(admin())->patchJson('/api/users/'.owner()->id, ['name' => 'x'])->assertForbidden();

    actingInBranch(owner())->postJson('/api/users', $newUser(['role' => 'admin']))->assertCreated();
});

it('stops managers from demoting or deactivating themselves', function () {
    $owner = owner();
    actingInBranch($owner)->patchJson("/api/users/{$owner->id}", ['role' => 'reception'])->assertUnprocessable();
    actingInBranch($owner)->patchJson("/api/users/{$owner->id}", ['is_active' => false])->assertUnprocessable();
});

it('signs a deactivated user out and blocks their login', function () {
    $reception = makeUser('reception', ['MN'], ['phone' => '01077770000', 'password' => 'secret-pass']);
    $reception->forceFill(['remember_token' => 'remembered-device'])->save();

    actingInBranch(admin())->patchJson("/api/users/{$reception->id}", ['is_active' => false])->assertOk()->assertJsonPath('is_active', false);
    expect($reception->fresh()->remember_token)->toBeNull();

    $this->postJson('/api/auth/login', ['login' => '01077770000', 'password' => 'secret-pass'], ['Referer' => 'http://localhost:3000'])->assertUnprocessable();
});

it('cuts off a deactivated user who is still signed in', function () {
    $reception = makeUser('reception', ['MN']);
    $reception->forceFill(['remember_token' => 'remembered-device'])->save();
    actingInBranch($reception)->getJson('/api/me')->assertOk();

    // An open session or a "remember me" cookie still resolves the account after it is deactivated.
    $reception->update(['is_active' => false]);
    actingInBranch($reception->fresh())->getJson('/api/me')->assertUnauthorized();

    expect($reception->fresh()->remember_token)->not->toBe('remembered-device');
});

it('signs a user out everywhere when a manager resets their password', function () {
    $reception = makeUser('reception', ['MN']);
    $reception->forceFill(['remember_token' => 'remembered-device'])->save();

    actingInBranch(admin())->postJson("/api/users/{$reception->id}/password", ['password' => 'new-secret-pass'])->assertOk();

    expect($reception->fresh()->remember_token)->toBeNull();
});

it('keeps user management away from other roles', function () {
    actingInBranch(makeUser('reception'))->getJson('/api/users')->assertForbidden();
});

it('lets only the owner change role permissions', function () {
    actingInBranch(admin())->putJson('/api/settings/roles/reception', ['permissions' => ['patients.view']])->assertForbidden();
    actingInBranch(owner())->putJson('/api/settings/roles/owner', ['permissions' => []])->assertUnprocessable();

    actingInBranch(owner())->putJson('/api/settings/roles/assistant', ['permissions' => ['patients.view', 'files.view']])->assertOk();
    $assistant = makeUser('assistant');
    actingInBranch($assistant)->postJson('/api/patients/'.makePatient()->id.'/files', ['type' => 'stl', 'original_name' => 'a.stl', 'size' => 10])
        ->assertForbidden();
});

it('adds and renames clinics, and edits branch details', function () {
    $clinic = actingInBranch(admin())->postJson('/api/settings/branches/'.branch('MS')->id.'/clinics', ['name' => 'عيادة 4'])->assertCreated()->json();
    actingInBranch(admin())->postJson('/api/settings/branches/'.branch('MS')->id.'/clinics', ['name' => 'عيادة 4'])->assertUnprocessable();
    actingInBranch(admin())->patchJson("/api/settings/clinics/{$clinic['id']}", ['is_active' => false])->assertOk()->assertJsonPath('is_active', false);
    actingInBranch(admin())->patchJson('/api/settings/branches/'.branch('MN')->id, ['phone' => '0502222222', 'maps_url' => 'https://maps.app.goo.gl/x'])
        ->assertOk()->assertJsonPath('phone', '0502222222');
});

it('shows the audit trail to managers only', function () {
    actingInBranch(admin())->postJson('/api/settings/branches/'.branch('MS')->id.'/clinics', ['name' => 'عيادة 9'])->assertCreated();

    actingInBranch(owner())->getJson('/api/activity?log=settings')->assertOk()->assertJsonPath('data.0.event', 'clinic_created');
    actingInBranch(makeUser('doctor'))->getJson('/api/activity')->assertForbidden();
});
