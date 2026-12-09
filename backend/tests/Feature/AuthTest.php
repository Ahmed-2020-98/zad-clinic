<?php

use App\Models\ErrorReport;
use PragmaRX\Google2FA\Google2FA;

beforeEach(function () {
    $this->withHeader('Referer', 'http://localhost:3000');
});

it('logs in with a mobile number', function () {
    makeUser('reception', ['MN'], ['phone' => '01000000099', 'password' => 'secret123']);

    $this->postJson('/api/auth/login', ['login' => '01000000099', 'password' => 'secret123'])
        ->assertOk()
        ->assertJsonPath('two_factor', false)
        ->assertJsonPath('user.roles.0', 'reception')
        ->assertJsonPath('user.two_factor_setup_required', false);

    $this->getJson('/api/me')->assertOk()->assertJsonPath('user.phone', '01000000099');
});

it('answers a guest with a 401, not a server error, even without a JSON Accept header', function () {
    $this->flushHeaders()->get('/api/system/health')
        ->assertUnauthorized()
        ->assertJsonPath('message', 'Unauthenticated.');

    expect(ErrorReport::count())->toBe(0);
});

it('rejects a wrong password and inactive users', function () {
    makeUser('reception', ['MN'], ['phone' => '01000000099', 'password' => 'secret123']);
    makeUser('reception', ['MN'], ['phone' => '01000000098', 'password' => 'secret123', 'is_active' => false]);

    $this->postJson('/api/auth/login', ['login' => '01000000099', 'password' => 'nope'])->assertUnprocessable();
    $this->postJson('/api/auth/login', ['login' => '01000000098', 'password' => 'secret123'])->assertUnprocessable();
});

it('blocks the owner until two-factor authentication is set up', function () {
    makeUser('owner', ['MN', 'MS'], ['phone' => '01000000001', 'password' => 'secret123']);

    $this->postJson('/api/auth/login', ['login' => '01000000001', 'password' => 'secret123'])
        ->assertOk()
        ->assertJsonPath('user.two_factor_setup_required', true);

    $this->getJson('/api/patients')->assertForbidden()->assertJsonPath('code', 'two_factor_setup_required');

    $secret = $this->postJson('/api/auth/two-factor/setup')->assertOk()->json('secret');
    $this->postJson('/api/auth/two-factor/confirm', ['code' => (new Google2FA)->getCurrentOtp($secret)])
        ->assertOk()
        ->assertJsonPath('user.two_factor_enabled', true);

    $this->getJson('/api/patients')->assertOk();
});

it('asks for the authenticator code when two-factor is enabled', function () {
    $google2fa = new Google2FA;
    $secret = $google2fa->generateSecretKey();
    $owner = makeUser('owner', ['MN', 'MS'], ['phone' => '01000000001', 'password' => 'secret123']);
    $owner->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => now()])->save();

    $this->postJson('/api/auth/login', ['login' => '01000000001', 'password' => 'secret123'])
        ->assertOk()
        ->assertJsonPath('two_factor', true)
        ->assertJsonMissingPath('user');
    $this->getJson('/api/me')->assertUnauthorized();

    $this->postJson('/api/auth/two-factor-challenge', ['code' => '000000'])->assertUnprocessable();
    $this->postJson('/api/auth/two-factor-challenge', ['code' => $google2fa->getCurrentOtp($secret)])
        ->assertOk()
        ->assertJsonPath('user.id', $owner->id);
});

it('skips two-factor entirely when it is switched off', function () {
    config(['auth.two_factor' => false]);
    $owner = makeUser('owner', ['MN', 'MS'], ['phone' => '01000000009', 'password' => 'secret123']);
    $owner->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();

    $this->postJson('/api/auth/login', ['login' => '01000000009', 'password' => 'secret123'])
        ->assertOk()
        ->assertJsonPath('two_factor', false)
        ->assertJsonPath('user.two_factor_setup_required', false);

});

it('lets an admin without two-factor use the API when it is switched off', function () {
    config(['auth.two_factor' => false]);
    actingInBranch(makeUser('admin', ['MN']))->getJson('/api/patients')->assertOk();
});
