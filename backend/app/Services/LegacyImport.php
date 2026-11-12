<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;

/**
 * Imports the old system's data (M-17) from three CSV files in a neutral format — see
 * docs/migration.md. A Dentalore export is first reshaped into these files; the import itself
 * never changes. Every row carries its old id, so running it again only adds what is new,
 * and it never sends a message to anyone.
 *
 *   patients.csv  legacy_id, file_number, full_name, phone, phone_alt, birth_year, gender, notes, created_at
 *   charges.csv   legacy_id, patient_legacy_id, branch_code, amount, date, description
 *   payments.csv  legacy_id, patient_legacy_id, branch_code, amount, date, method, notes
 *
 * Amounts are in pounds as written in the old system ("1500" or "1500.50").
 */
class LegacyImport
{
    /** Arabic-Indic digits as typed in the old system (mapped per character: they are multibyte). */
    private const DIGITS = ['٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9'];

    private array $errors = [];

    private array $counts = [];

    private array $patientIds = [];

    private array $branches;

    public function __construct(private string $dir, private bool $dryRun = false, private ?int $userId = null)
    {
        $this->branches = Branch::pluck('id', 'code')->all();
        $this->userId ??= User::role('owner')->value('id');
    }

    public function run(): array
    {
        foreach (['patients', 'charges', 'payments'] as $file) {
            if (! is_file("{$this->dir}/{$file}.csv")) {
                throw new RuntimeException("Missing {$this->dir}/{$file}.csv");
            }
        }

        // A dry run goes through every row inside a transaction that is rolled back.
        DB::beginTransaction();
        try {
            $this->patients();
            $this->ledger('charges', 'charge');
            $this->ledger('payments', 'payment');
            $report = $this->report();
            $this->dryRun ? DB::rollBack() : DB::commit();
        } catch (Throwable $e) {
            DB::rollBack();
            throw $e;
        }

        return $report;
    }

    private function patients(): void
    {
        $this->counts['patients'] = ['rows' => 0, 'created' => 0, 'existing' => 0, 'errors' => 0];
        $known = Patient::whereNotNull('legacy_id')->pluck('id', 'legacy_id')->all();

        foreach ($this->rows('patients') as $line => $r) {
            $this->counts['patients']['rows']++;
            $legacy = trim($r['legacy_id'] ?? '');
            if ($legacy === '' || trim($r['full_name'] ?? '') === '') {
                $this->fail('patients', $line, 'legacy_id and full_name are required');

                continue;
            }
            if (isset($known[$legacy])) {
                $this->patientIds[$legacy] = $known[$legacy];
                $this->counts['patients']['existing']++;

                continue;
            }
            $created = $this->date($r['created_at'] ?? null) ?? now();
            $patient = Patient::create([
                'full_name' => trim($r['full_name']),
                'phone' => $this->phone($r['phone'] ?? '') ?? '',
                'phone_alt' => $this->phone($r['phone_alt'] ?? ''),
                'birth_year' => ctype_digit(trim($r['birth_year'] ?? '')) ? (int) $r['birth_year'] : null,
                'gender' => in_array($r['gender'] ?? null, ['male', 'female'], true) ? $r['gender'] : null,
                'notes' => trim($r['notes'] ?? '') ?: null,
                'created_by' => $this->userId,
            ]);
            $patient->forceFill([
                'legacy_id' => $legacy,
                'legacy_file_number' => trim($r['file_number'] ?? '') ?: null,
                'created_at' => $created,
                'updated_at' => $created,
            ])->saveQuietly();
            $this->patientIds[$legacy] = $patient->id;
            $known[$legacy] = $patient->id;
            $this->counts['patients']['created']++;
        }
    }

    private function ledger(string $file, string $type): void
    {
        $this->counts[$file] = ['rows' => 0, 'created' => 0, 'existing' => 0, 'errors' => 0, 'amount' => 0];
        $known = LedgerEntry::whereNotNull('legacy_id')->where('legacy_id', 'like', "{$file}:%")->pluck('legacy_id')->flip()->all();
        $patients = $this->patientIds + Patient::whereNotNull('legacy_id')->pluck('id', 'legacy_id')->all();

        foreach ($this->rows($file) as $line => $r) {
            $this->counts[$file]['rows']++;
            $legacy = "{$file}:".trim($r['legacy_id'] ?? '');
            $amount = $this->piasters($r['amount'] ?? '');
            $patientId = $patients[trim($r['patient_legacy_id'] ?? '')] ?? null;
            $branchId = $this->branches[strtoupper(trim($r['branch_code'] ?? ''))] ?? null;
            $date = $this->date($r['date'] ?? null);

            $problem = match (true) {
                $legacy === "{$file}:" => 'legacy_id is required',
                ! $patientId => 'unknown patient_legacy_id '.($r['patient_legacy_id'] ?? ''),
                ! $branchId => 'unknown branch_code '.($r['branch_code'] ?? ''),
                ! $amount => 'amount must be a positive number',
                ! $date => 'date is not a date',
                default => null,
            };
            if ($problem) {
                $this->fail($file, $line, $problem);

                continue;
            }
            $this->counts[$file]['amount'] += $amount;
            if (isset($known[$legacy])) {
                $this->counts[$file]['existing']++;

                continue;
            }

            $entry = LedgerEntry::create([
                'patient_id' => $patientId,
                'branch_id' => $branchId,
                'type' => $type,
                'amount' => $amount,
                'method' => $type === 'payment' ? (in_array($r['method'] ?? '', LedgerEntry::METHODS, true) ? $r['method'] : 'cash') : null,
                'notes' => trim(($r['description'] ?? $r['notes'] ?? '') ?: '').' [Dentalore]',
                'created_by' => $this->userId,
            ]);
            $entry->forceFill(['legacy_id' => $legacy, 'created_at' => $date, 'updated_at' => $date])->saveQuietly();
            $known[$legacy] = true;
            $this->counts[$file]['created']++;
        }
    }

    /**
     * Acceptance (spec P8): the patient count and total payments must equal the old system's.
     * "source" is what the files hold; "system" is what the database holds for imported rows.
     */
    private function report(): array
    {
        $sourcePatients = $this->counts['patients']['rows'] - $this->counts['patients']['errors'];
        $systemPatients = Patient::whereNotNull('legacy_id')->count();
        $sourcePayments = $this->counts['payments']['amount'];
        $systemPayments = (int) LedgerEntry::where('legacy_id', 'like', 'payments:%')->sum('amount');
        $sourceCharges = $this->counts['charges']['amount'];
        $systemCharges = (int) LedgerEntry::where('legacy_id', 'like', 'charges:%')->sum('amount');

        return [
            'dry_run' => $this->dryRun,
            'counts' => $this->counts,
            'reconciliation' => [
                'patients' => ['source' => $sourcePatients, 'system' => $systemPatients, 'match' => $sourcePatients === $systemPatients],
                'payments' => ['source' => $sourcePayments, 'system' => $systemPayments, 'match' => $sourcePayments === $systemPayments],
                'charges' => ['source' => $sourceCharges, 'system' => $systemCharges, 'match' => $sourceCharges === $systemCharges],
            ],
            'errors' => array_slice($this->errors, 0, 200),
            'error_count' => count($this->errors),
        ];
    }

    /** @return \Generator<int, array<string, string>> line number → row keyed by header */
    private function rows(string $file): \Generator
    {
        $handle = fopen("{$this->dir}/{$file}.csv", 'r');
        $header = fgetcsv($handle);
        if (! $header) {
            return;
        }
        $header = array_map(fn ($h) => strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $h))), $header);
        $line = 1;
        while (($cells = fgetcsv($handle)) !== false) {
            $line++;
            if ($cells === [null]) {
                continue; // blank line
            }
            yield $line => array_combine($header, array_pad(array_slice($cells, 0, count($header)), count($header), ''));
        }
        fclose($handle);
    }

    private function fail(string $file, int $line, string $message): void
    {
        $this->counts[$file]['errors']++;
        $this->errors[] = "{$file}.csv line {$line}: {$message}";
    }

    private function piasters(string $value): ?int
    {
        $value = str_replace([',', ' ', 'ج.م', 'EGP'], '', strtr(trim($value), self::DIGITS));

        return is_numeric($value) && (float) $value > 0 ? (int) round((float) $value * 100) : null;
    }

    private function phone(string $value): ?string
    {
        $digits = preg_replace('/[^\d+]/', '', strtr($value, self::DIGITS));

        return $digits !== '' ? $digits : null;
    }

    private function date(?string $value): ?Carbon
    {
        try {
            return $value && trim($value) !== '' ? Carbon::parse(trim($value)) : null;
        } catch (Throwable) {
            return null;
        }
    }
}
