<?php

use App\Backups\BackupCrypto;
use App\Backups\GoogleDrive;
use App\Console\Commands\BackupDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

const PASSPHRASE = 'a long test passphrase';

function backupFile(int $bytes): string
{
    $path = sys_get_temp_dir().'/zad-test-'.uniqid().'.sql.gz';
    file_put_contents($path, random_bytes($bytes));

    return $path;
}

function useDrive(): void
{
    config(['backup.passphrase' => PASSPHRASE, 'backup.drive' => [
        'client_id' => 'client', 'client_secret' => 'secret', 'refresh_token' => 'refresh', 'folder_id' => 'FOLDER', 'keep' => 2,
    ]]);
}

it('encrypts a backup so only the passphrase opens it', function () {
    // Over one 4 MB chunk, so chunking and the last-chunk flag are both exercised.
    $plain = backupFile(4 * 1024 * 1024 + 1234);
    BackupCrypto::encrypt($plain, "{$plain}.enc", PASSPHRASE);

    expect(file_get_contents("{$plain}.enc"))->not->toContain(substr(file_get_contents($plain), 0, 64));

    BackupCrypto::decrypt("{$plain}.enc", "{$plain}.out", PASSPHRASE);
    expect(md5_file("{$plain}.out"))->toBe(md5_file($plain));

    expect(fn () => BackupCrypto::decrypt("{$plain}.enc", "{$plain}.bad", 'not the right passphrase'))->toThrow(RuntimeException::class, 'Wrong passphrase')
        ->and(file_exists("{$plain}.bad"))->toBeFalse();

    // A copy cut short is refused, not half-restored.
    $cut = file_get_contents("{$plain}.enc");
    file_put_contents("{$plain}.cut", substr($cut, 0, (int) (strlen($cut) * 0.6)));
    expect(fn () => BackupCrypto::decrypt("{$plain}.cut", "{$plain}.cut.out", PASSPHRASE))->toThrow(RuntimeException::class);
});

it('refuses a short passphrase', function () {
    $plain = backupFile(100);
    expect(fn () => BackupCrypto::encrypt($plain, "{$plain}.enc", 'short'))->toThrow(RuntimeException::class, 'at least 12');
});

it('uploads the encrypted copy to Drive and keeps only the newest', function () {
    useDrive();
    Http::fake([
        'oauth2.googleapis.com/token' => Http::response(['access_token' => 'ACCESS']),
        'www.googleapis.com/upload/drive/v3/files*' => Http::response([], 200, ['Location' => 'https://www.googleapis.com/upload/session/1']),
        'www.googleapis.com/upload/session/1' => Http::response(['id' => 'NEW']),
        'www.googleapis.com/drive/v3/files?*' => Http::response(['files' => [['id' => 'NEW'], ['id' => 'A'], ['id' => 'B'], ['id' => 'C']]]),
        'www.googleapis.com/drive/v3/files/*' => Http::response(null, 204),
    ]);
    $plain = backupFile(2000);

    expect(GoogleDrive::configured())->toBeTrue()
        ->and(BackupDatabase::copyOffsite($plain))->toBe(2)
        ->and(file_exists("{$plain}.enc"))->toBeFalse()
        ->and(Cache::get(BackupDatabase::OFFSITE))->not->toBeNull();

    Http::assertSent(fn (Request $r) => str_contains($r->url(), 'uploadType=resumable') && $r['name'] === basename($plain).'.enc' && $r['parents'] === ['FOLDER']);
    // What went up is the encrypted file, never the plain dump.
    Http::assertSent(fn (Request $r) => $r->url() === 'https://www.googleapis.com/upload/session/1' && str_starts_with($r->body(), 'ZADBK1'));
    Http::assertSent(fn (Request $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), '/files/B'));
    Http::assertSent(fn (Request $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), '/files/C'));
    Http::assertNotSent(fn (Request $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), '/files/A'));
});

it('leaves the local backup alone when Drive fails', function () {
    useDrive();
    Http::fake(['oauth2.googleapis.com/token' => Http::response(['error' => 'invalid_grant', 'error_description' => 'Token has been revoked'], 400)]);
    $plain = backupFile(2000);

    expect(fn () => BackupDatabase::copyOffsite($plain))->toThrow(RuntimeException::class, 'Token has been revoked')
        ->and(file_exists($plain))->toBeTrue()
        ->and(file_exists("{$plain}.enc"))->toBeFalse()
        ->and(Cache::get(BackupDatabase::OFFSITE))->toBeNull();
});

it('shows the off-server copy on the health screen and warns when it is stale', function () {
    $owner = makeUser('owner', ['MN', 'MS']);
    $owner->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    $health = fn () => actingInBranch($owner)->getJson('/api/system/health')->assertOk()->json('checks.backup');

    expect($health()['offsite'])->toBe(['configured' => false, 'last_at' => null]);

    useDrive();
    expect($health()['offsite']['configured'])->toBeTrue()->and($health()['ok'])->toBeFalse(); // connected, nothing uploaded yet

    Cache::forever(BackupDatabase::OFFSITE, now()->subHours(30)->toIso8601String());
    expect($health()['ok'])->toBeFalse();
});

it('connects Drive and writes the settings into .env without showing a secret', function () {
    $dir = sys_get_temp_dir().'/zad-env-'.uniqid();
    mkdir($dir);
    file_put_contents("{$dir}/.env", "APP_ENV=production\nBACKUP_PASSPHRASE=\n");
    app()->useEnvironmentPath($dir);
    Http::fake([
        'oauth2.googleapis.com/token' => Http::sequence()
            ->push(['refresh_token' => 'REFRESH-1', 'access_token' => 'A1'])
            ->push(['access_token' => 'A2']),
        'www.googleapis.com/drive/v3/files' => Http::response(['id' => 'FOLDER-9']),
    ]);

    $this->artisan('backup:drive-connect')
        ->expectsQuestion('OAuth client ID', 'client-123.apps.googleusercontent.com')
        ->expectsQuestion('OAuth client secret (hidden)', 'GOCSPX-secret')
        ->expectsQuestion('Backup passphrase, at least 16 characters (hidden)', 'correct horse battery staple')
        ->expectsQuestion('The passphrase again', 'correct horse battery staple')
        ->expectsQuestion('Paste the address (or just the code)', 'http://localhost/?code=4%2Fabc&scope=x')
        ->doesntExpectOutputToContain('GOCSPX-secret')
        ->doesntExpectOutputToContain('REFRESH-1')
        ->expectsOutputToContain('Connected')
        ->assertSuccessful();

    $env = file_get_contents("{$dir}/.env");
    expect($env)->toContain('APP_ENV=production')
        ->toContain('BACKUP_DRIVE_CLIENT_ID=client-123.apps.googleusercontent.com')
        ->toContain('BACKUP_DRIVE_CLIENT_SECRET=GOCSPX-secret')
        ->toContain('BACKUP_DRIVE_REFRESH_TOKEN=REFRESH-1')
        ->toContain('BACKUP_DRIVE_FOLDER_ID=FOLDER-9')
        ->toContain('BACKUP_PASSPHRASE="correct horse battery staple"')
        ->and(glob("{$dir}/.env.bak-*"))->toHaveCount(1);
    Http::assertSent(fn (Request $r) => ($r->data()['code'] ?? null) === '4/abc');
});

it('saves nothing when the two passphrases differ', function () {
    $this->artisan('backup:drive-connect')
        ->expectsQuestion('OAuth client ID', 'client')
        ->expectsQuestion('OAuth client secret (hidden)', 'secret')
        ->expectsQuestion('Backup passphrase, at least 16 characters (hidden)', 'correct horse battery staple')
        ->expectsQuestion('The passphrase again', 'something else entirely')
        ->expectsOutputToContain('Nothing was saved')
        ->assertFailed();
});
