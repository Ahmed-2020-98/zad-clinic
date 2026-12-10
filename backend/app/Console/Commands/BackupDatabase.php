<?php

namespace App\Console\Commands;

use App\Backups\BackupCrypto;
use App\Backups\GoogleDrive;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Daily database backup kept 30 days (spec). Writes a gzipped mysqldump to storage/app/backups.
 * Hostinger also keeps its own backups; this one is ours to restore from without a ticket.
 *   php artisan backup:database
 *   gunzip < storage/app/backups/zad-….sql.gz | mysql -u USER -p DATABASE   (restore)
 */
class BackupDatabase extends Command
{
    /** When the last encrypted copy reached Google Drive (the System screen warns when it is stale). */
    public const OFFSITE = 'backup:offsite-last';

    protected $signature = 'backup:database {--keep= : days to keep (default BACKUP_KEEP_DAYS, 30)}';

    protected $description = 'Dump the database to storage/app/backups and prune old dumps';

    public function handle(): int
    {
        $db = config('database.connections.'.config('database.default'));
        if (($db['driver'] ?? null) !== 'mysql' && ($db['driver'] ?? null) !== 'mariadb') {
            $this->warn('Only MySQL is backed up by this command.');

            return self::SUCCESS;
        }

        $dir = storage_path('app/backups');
        File::ensureDirectoryExists($dir, 0700);
        $file = $dir.'/zad-'.now()->format('Ymd-His').'.sql.gz';

        // MySQL's dump carries GTID state that blocks restoring it onto a running server (found in
        // the restore drill); MariaDB's mysqldump has no such option, so only pass it when supported.
        $help = new Process(['mysqldump', '--help']);
        $help->run();
        $gtid = str_contains($help->getOutput(), 'set-gtid-purged') ? '--set-gtid-purged=OFF ' : '';

        // The password goes through the environment, never the command line (ps would show it).
        $process = Process::fromShellCommandline(
            'mysqldump '.$gtid.'--single-transaction --quick --routines --no-tablespaces -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" | gzip > "$OUT"',
            null,
            ['DB_HOST' => $db['host'], 'DB_PORT' => (string) $db['port'], 'DB_USER' => $db['username'], 'DB_NAME' => $db['database'], 'MYSQL_PWD' => $db['password'], 'OUT' => $file],
            null,
            900,
        );
        $process->run();
        if (! $process->isSuccessful() || filesize($file) < 1024) {
            @unlink($file);
            $this->error('Backup failed: '.trim($process->getErrorOutput()));

            return self::FAILURE;
        }

        $cutoff = now()->subDays((int) ($this->option('keep') ?: config('backup.keep_days')))->getTimestamp();
        foreach (glob($dir.'/zad-*.sql.gz') as $old) {
            if (filemtime($old) < $cutoff) {
                unlink($old);
            }
        }
        $this->info('Backup written: '.basename($file).' ('.round(filesize($file) / 1024).' KB)');
        $this->offsite($file);

        return self::SUCCESS;
    }

    /**
     * ADR 0010: an encrypted copy on the center's Google Drive, once it is connected. A failure here
     * is reported (log, System screen) but does not fail the local backup, which is already safe.
     */
    private function offsite(string $file): void
    {
        if (! GoogleDrive::configured()) {
            return;
        }
        try {
            $pruned = self::copyOffsite($file);
            $this->info('Encrypted copy uploaded to Google Drive'.($pruned ? " ({$pruned} old copies removed)" : '').'.');
        } catch (Throwable $e) {
            report($e);
            $this->error('Off-server copy failed: '.$e->getMessage());
        }
    }

    /** Encrypts the dump, uploads it, prunes Drive to the newest copies. Returns how many were pruned. */
    public static function copyOffsite(string $file): int
    {
        $encrypted = $file.'.enc';
        try {
            BackupCrypto::encrypt($file, $encrypted, (string) config('backup.passphrase'));
            $drive = GoogleDrive::fromConfig();
            $drive->upload($encrypted);
            $pruned = $drive->prune((int) config('backup.drive.keep'));
            Cache::forever(self::OFFSITE, now()->toIso8601String());

            return $pruned;
        } finally {
            @unlink($encrypted);
        }
    }
}
