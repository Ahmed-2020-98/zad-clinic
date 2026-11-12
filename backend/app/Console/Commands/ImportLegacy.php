<?php

namespace App\Console\Commands;

use App\Services\LegacyImport;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * M-17: import patients, charges and payments from the old system (see docs/migration.md).
 *   php artisan import:legacy storage/app/imports/dentalore --dry-run
 */
class ImportLegacy extends Command
{
    protected $signature = 'import:legacy {dir : folder holding patients.csv, charges.csv and payments.csv} {--dry-run : check everything and report, then roll back}';

    protected $description = 'Import data from the old system and reconcile the totals';

    public function handle(): int
    {
        $report = (new LegacyImport(rtrim($this->argument('dir'), '/'), (bool) $this->option('dry-run')))->run();

        $this->table(['File', 'Rows', 'Created', 'Already there', 'Errors'], collect($report['counts'])->map(
            fn ($c, $file) => [$file, $c['rows'], $c['created'], $c['existing'], $c['errors']]
        )->values());

        $egp = fn (int $p) => number_format($p / 100, 2);
        $this->table(['Check', 'Old system (files)', 'This system', 'Match'], [
            ['Patients', $report['reconciliation']['patients']['source'], $report['reconciliation']['patients']['system'], $report['reconciliation']['patients']['match'] ? 'yes' : 'NO'],
            ['Payments (EGP)', $egp($report['reconciliation']['payments']['source']), $egp($report['reconciliation']['payments']['system']), $report['reconciliation']['payments']['match'] ? 'yes' : 'NO'],
            ['Charges (EGP)', $egp($report['reconciliation']['charges']['source']), $egp($report['reconciliation']['charges']['system']), $report['reconciliation']['charges']['match'] ? 'yes' : 'NO'],
        ]);

        foreach (array_slice($report['errors'], 0, 20) as $error) {
            $this->warn($error);
        }
        $path = 'imports/report-'.now()->format('Ymd-His').($report['dry_run'] ? '-dry' : '').'.json';
        Storage::disk('local')->put($path, json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        $this->info(($report['dry_run'] ? 'Dry run — nothing was saved. ' : '')."Full report: storage/app/private/{$path}");

        $matched = collect($report['reconciliation'])->every(fn ($r) => $r['match']);

        return $matched && ! $report['error_count'] ? self::SUCCESS : self::FAILURE;
    }
}
