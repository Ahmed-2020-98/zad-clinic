<?php

namespace App\Console\Commands;

use App\Backups\BackupCrypto;
use Illuminate\Console\Command;
use Throwable;

/**
 * ADR 0010: turns an encrypted copy downloaded from Google Drive back into the gzipped dump.
 *   php artisan backup:decrypt zad-20261211-030004.sql.gz.enc
 *   gunzip < zad-20261211-030004.sql.gz | mysql -u USER -p DATABASE   (restore)
 * The passphrase is asked for, hidden; it is the center's, not anything on this server.
 */
class BackupDecrypt extends Command
{
    protected $signature = 'backup:decrypt {file : the .sql.gz.enc file} {--out= : where to write the .sql.gz (default: next to it)}';

    protected $description = 'Decrypt an off-server backup copy';

    public function handle(): int
    {
        $in = (string) $this->argument('file');
        $out = (string) ($this->option('out') ?: preg_replace('/\.enc$/', '', $in));
        if ($out === $in) {
            $out .= '.decrypted';
        }

        try {
            BackupCrypto::decrypt($in, $out, (string) $this->secret('Backup passphrase'));
        } catch (Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }
        $this->info("Decrypted: {$out}");

        return self::SUCCESS;
    }
}
