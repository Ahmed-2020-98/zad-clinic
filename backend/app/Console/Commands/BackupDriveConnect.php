<?php

namespace App\Console\Commands;

use App\Backups\GoogleDrive;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;

/**
 * ADR 0010, once per server: connects the center's Google Drive for the encrypted backup copies.
 * Run over SSH with whoever owns the center's Google account (see docs/backup-drive.md):
 *   php artisan backup:drive-connect
 * It asks for the OAuth client (type "Desktop") made in Google Cloud Console and the backup
 * passphrase (both hidden), prints the consent link, takes the address Google sends the browser to,
 * makes a backup folder and writes the settings into .env itself (after a copy of .env), so no
 * secret is ever shown on screen.
 */
class BackupDriveConnect extends Command
{
    protected $signature = 'backup:drive-connect {--folder=Zad Dental backups : name of the folder made on Drive}';

    protected $description = "Connect the center's Google Drive for the encrypted off-server backups";

    private const MIN_PASSPHRASE = 16;

    public function handle(): int
    {
        $clientId = trim((string) $this->ask('OAuth client ID'));
        $clientSecret = trim((string) $this->secret('OAuth client secret (hidden)'));
        if ($clientId === '' || $clientSecret === '') {
            $this->error('Both the client ID and the secret are needed.');

            return self::FAILURE;
        }

        $passphrase = (string) $this->secret('Backup passphrase, at least '.self::MIN_PASSPHRASE.' characters (hidden)');
        if (mb_strlen($passphrase) < self::MIN_PASSPHRASE || $passphrase !== (string) $this->secret('The passphrase again')) {
            $this->error('The passphrase is too short or the two entries differ. Nothing was saved.');

            return self::FAILURE;
        }

        $this->line("Open this link, sign in with the center's Google account and allow access:");
        $this->line(GoogleDrive::consentUrl($clientId));
        $this->line('The browser then goes to a "localhost" page that does not load. Copy that page\'s whole address.');
        $answer = trim((string) $this->ask('Paste the address (or just the code)'));
        parse_str((string) parse_url($answer, PHP_URL_QUERY), $query);
        $code = $query['code'] ?? $answer;

        $refresh = GoogleDrive::refreshTokenFor($clientId, $clientSecret, $code);
        $folder = (new GoogleDrive(['client_id' => $clientId, 'client_secret' => $clientSecret, 'refresh_token' => $refresh, 'folder_id' => null]))
            ->createFolder((string) $this->option('folder'));

        $backup = $this->writeEnv([
            'BACKUP_DRIVE_CLIENT_ID' => $clientId,
            'BACKUP_DRIVE_CLIENT_SECRET' => $clientSecret,
            'BACKUP_DRIVE_REFRESH_TOKEN' => $refresh,
            'BACKUP_DRIVE_FOLDER_ID' => $folder,
            'BACKUP_PASSPHRASE' => $passphrase,
        ]);
        if (app()->configurationIsCached()) {
            Artisan::call('optimize');
        }

        $this->info("Connected: folder \"{$this->option('folder')}\" made on Drive and the settings saved in .env (previous copy: {$backup}).");
        $this->line('Keep the passphrase in a password manager too: without it the copies on Drive cannot be opened.');
        $this->line('Check it now with: php artisan backup:database');

        return self::SUCCESS;
    }

    /** Sets the keys in .env (replacing or adding them) after keeping a copy. Returns the copy's name. */
    private function writeEnv(array $values): string
    {
        $path = app()->environmentFilePath();
        $env = is_file($path) ? (string) file_get_contents($path) : '';
        $copy = basename($path).'.bak-'.now()->format('Ymd-His');
        if ($env !== '') {
            copy($path, dirname($path).'/'.$copy);
        }

        foreach ($values as $key => $value) {
            if (preg_match('/[^A-Za-z0-9_.:\/-]/', $value)) {
                $value = '"'.addcslashes($value, '"\\$').'"';
            }
            $line = "{$key}={$value}";
            $pattern = '/^'.preg_quote($key, '/').'=.*$/m';
            $env = preg_match($pattern, $env)
                ? preg_replace_callback($pattern, fn () => $line, $env)
                : rtrim($env)."\n{$line}\n";
        }
        file_put_contents($path, $env);
        @chmod($path, 0600);

        return $copy;
    }
}
