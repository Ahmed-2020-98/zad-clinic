<?php

namespace App\Console\Commands;

use App\Services\LegacyImport;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * M-17: import patients, procedures, doctors, bookings and (optionally) charges and payments from the old system (see docs/migration.md).
 *   php artisan import:legacy storage/app/imports/dentalore --dry-run
 */
class ImportLegacy extends Command
{
    protected $signature = 'import:legacy {dir : folder holding patients.csv and, optionally, procedures, doctors, appointments, charges and payments CSVs} {--dry-run : check everything and report, then roll back} {--skip-invalid : save the valid rows even when some rows have errors}';

    protected $description = 'Import data from the old system and reconcile the totals';

    public function handle(): int
    {
        $dir = rtrim($this->argument('dir'), '/');
        // Cut-over is accepted only against Dentalore's own totals (P8), so a real run needs them.
        if (! $this->option('dry-run') && ! LegacyImport::hasTotals($dir)) {
            $this->error("Put Dentalore's patient count (and payments total, if payments are moved) in {$dir}/dentalore-totals.json first (see docs/migration.md).");

            return self::FAILURE;
        }
        $report = (new LegacyImport($dir, (bool) $this->option('dry-run'), skipInvalid: (bool) $this->option('skip-invalid')))->run();

        $this->table(['File', 'Rows', 'Created', 'Already there', 'Errors'], collect($report['counts'])->map(
            fn ($c, $file) => [$file, $c['rows'], $c['created'], $c['existing'], $c['errors']]
        )->values());

        $egp = fn (int $p) => intdiv($p, 100).'.'.str_pad((string) ($p % 100), 2, '0', STR_PAD_LEFT);
        $labels = [
            'patients' => ['Patients (files)', false], 'payments' => ['Payments EGP (files)', true], 'charges' => ['Charges EGP (files)', true],
            'dentalore_patients' => ['Patients (Dentalore)', false], 'dentalore_payments' => ['Payments EGP (Dentalore)', true],
            'balances' => ['Balances EGP, owed minus credit (files)', true], 'dentalore_balances' => ['Balances EGP (Dentalore)', true],
        ];
        $this->table(['Check', 'Old system', 'This system', 'Match'], collect($report['reconciliation'])->map(function ($r, $key) use ($labels, $egp) {
            [$label, $money] = $labels[$key];

            return [$label, $money ? $egp($r['source']) : $r['source'], $money ? $egp($r['system']) : $r['system'], $r['match'] ? 'yes' : 'NO'];
        })->values());
        if (! $report['dentalore_totals']) {
            $this->warn('No dentalore-totals.json: only the files were checked, not Dentalore itself.');
        }
        if ($voided = $report['counts']['balances']['voided'] ?? 0) {
            $this->line("Balances from an earlier snapshot voided: {$voided}.");
        }

        foreach (array_slice($report['errors'], 0, 20) as $error) {
            $this->warn($error);
        }
        $path = 'imports/report-'.now()->format('Ymd-His').($report['dry_run'] ? '-dry' : '').'.json';
        Storage::disk('local')->put($path, json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        $this->info(match (true) {
            $report['dry_run'] => 'Dry run — nothing was saved. ',
            ! $report['saved'] && $report['error_count'] => 'Some rows have errors — nothing was saved. Fix them, or rerun with --skip-invalid. ',
            ! $report['saved'] => 'A total does not match the old system — nothing was saved. ',
            default => '',
        }."Full report: storage/app/private/{$path}");

        $matched = collect($report['reconciliation'])->every(fn ($r) => $r['match']);

        return $matched && ! $report['error_count'] ? self::SUCCESS : self::FAILURE;
    }
}
