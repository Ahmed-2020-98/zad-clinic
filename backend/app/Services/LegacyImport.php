<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Clinic;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\Procedure;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/**
 * Imports the old system's data (M-17) from CSV files in a neutral format — see docs/migration.md.
 * A Dentalore export is first reshaped into these files (scripts/dentalore/convert.py); the import
 * itself never changes. Every row carries its old id, so running it again only adds what is new,
 * and it never sends a message to anyone. Only patients.csv is required.
 *
 *   patients.csv      legacy_id, file_number, full_name, phone, phone_alt, birth_year, gender, address,
 *                     occupation, allergies, notes, created_at
 *   procedures.csv    legacy_id, name_ar, name_en, category, scope, price, is_implant, keep_price
 *   doctors.csv       legacy_id, name
 *   appointments.csv  legacy_id, patient_legacy_id, doctor_legacy_id, branch_code, starts_at, minutes, status, notes
 *   charges.csv       legacy_id, patient_legacy_id, branch_code, amount, date, description
 *   payments.csv      legacy_id, patient_legacy_id, branch_code, amount, date, method, notes
 *   balances.csv      patient_legacy_id, branch_code, amount, date
 *
 * balances.csv carries each patient's balance in the old system as one entry «رصيد سابق من Dentalore»
 * (owed: a charge; credit, a negative amount: a payment), instead of the full history. It was
 * neither earned nor collected here, so it stays out of revenue, collections and the cash box
 * (LedgerEntry::scopeExceptCarriedBalances). Each file is a snapshot dated by its rows: importing a
 * newer one (on cut-over day) voids the earlier snapshot's entries and adds the new balances.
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

    /**
     * @param  bool  $skipInvalid  keep the valid rows when some rows have errors; by default one bad row saves nothing
     */
    public function __construct(private string $dir, private bool $dryRun = false, private ?int $userId = null, private bool $skipInvalid = false)
    {
        $this->branches = Branch::pluck('id', 'code')->all();
        $this->userId ??= User::role('owner')->value('id');
    }

    public function run(): array
    {
        if (! $this->has('patients')) {
            throw new RuntimeException("Missing {$this->dir}/patients.csv");
        }

        // Every row goes through one transaction. It is kept only on a real run with no bad rows
        // (or with --skip-invalid), so a failed cut-over leaves the database as it was.
        DB::beginTransaction();
        try {
            $this->patients();
            $this->has('procedures') && $this->procedures();
            $doctors = $this->has('doctors') ? $this->doctors() : [];
            $this->has('appointments') && $this->appointments($doctors);
            $this->has('charges') && $this->ledger('charges', 'charge');
            $this->has('payments') && $this->ledger('payments', 'payment');
            $this->has('balances') && $this->balances();
            $report = $this->report();
            // A total that does not match the old system means rows went missing: keep nothing,
            // unless --skip-invalid says to keep the valid rows anyway (the report still shows the gap).
            $report['matched'] = collect($report['reconciliation'])->every(fn ($r) => $r['match']);
            $report['saved'] = ! $this->dryRun && (($this->errors === [] && $report['matched']) || $this->skipInvalid);
            $report['saved'] ? DB::commit() : DB::rollBack();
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
            $allergies = $this->list($r['allergies'] ?? '');
            $patient = Patient::create([
                'full_name' => trim($r['full_name']),
                'phone' => $this->phone($r['phone'] ?? '') ?? '',
                'phone_alt' => $this->phone($r['phone_alt'] ?? ''),
                'birth_year' => ctype_digit(trim($r['birth_year'] ?? '')) ? (int) $r['birth_year'] : null,
                'gender' => in_array($r['gender'] ?? null, ['male', 'female'], true) ? $r['gender'] : null,
                'address' => Str::limit(trim($r['address'] ?? ''), 250, '') ?: null,
                'occupation' => Str::limit(trim($r['occupation'] ?? ''), 100, '') ?: null,
                // Only a recorded allergy is a "yes"; an empty column is "not asked", not "no".
                'allergies' => $allergies ?: null,
                'has_allergies' => $allergies ? true : null,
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

    /**
     * Price-list procedures, matched by old id or Arabic name. A match takes the old system's price,
     * except rows marked keep_price (procedures whose price here is already the center's real one).
     */
    private function procedures(): void
    {
        $this->counts['procedures'] = ['rows' => 0, 'created' => 0, 'existing' => 0, 'errors' => 0];
        $categories = ['diagnostic', 'preventive', 'restorative', 'endodontic', 'prosthodontic', 'surgery', 'periodontic', 'orthodontic', 'cosmetic', 'pediatric', 'other'];

        foreach ($this->rows('procedures') as $line => $r) {
            $this->counts['procedures']['rows']++;
            $legacy = trim($r['legacy_id'] ?? '');
            $name = trim($r['name_ar'] ?? '');
            $price = trim($r['price'] ?? '') === '' ? null : ($this->piasters($r['price']) ?? (preg_match('/^0+(\.0+)?$/', trim($r['price'])) ? 0 : null));
            if ($legacy === '' || $name === '' || $price === null) {
                $this->fail('procedures', $line, 'legacy_id, name_ar and a price are required');

                continue;
            }
            $existing = Procedure::where('legacy_id', $legacy)->first() ?? Procedure::whereNull('legacy_id')->where('name_ar', $name)->first();
            if ($existing) {
                $existing->forceFill(['legacy_id' => $legacy] + (($r['keep_price'] ?? '') === '1' ? [] : ['price' => $price]))->save();
                $this->counts['procedures']['existing']++;

                continue;
            }
            Procedure::create([
                'name_ar' => $name,
                'name_en' => trim($r['name_en'] ?? '') ?: $name,
                'category' => in_array($r['category'] ?? '', $categories, true) ? $r['category'] : 'other',
                'scope' => in_array($r['scope'] ?? '', ['tooth', 'surface', 'arch', 'mouth'], true) ? $r['scope'] : 'tooth',
                'price' => $price,
                'is_implant' => ($r['is_implant'] ?? '') === '1',
            ])->forceFill(['legacy_id' => $legacy])->save();
            $this->counts['procedures']['created']++;
        }
    }

    /**
     * Doctors as inactive accounts (no login) in both branches, until the center sends their details.
     * A doctor already here with the same name is used as is.
     *
     * @return array<string, int> old id → user id
     */
    private function doctors(): array
    {
        $this->counts['doctors'] = ['rows' => 0, 'created' => 0, 'existing' => 0, 'errors' => 0];
        $ids = [];

        foreach ($this->rows('doctors') as $line => $r) {
            $this->counts['doctors']['rows']++;
            $legacy = trim($r['legacy_id'] ?? '');
            $name = trim($r['name'] ?? '');
            if ($legacy === '' || $name === '') {
                $this->fail('doctors', $line, 'legacy_id and name are required');

                continue;
            }
            $user = User::where('legacy_id', $legacy)->first() ?? User::whereNull('legacy_id')->where('name', $name)->first();
            if ($user) {
                $user->legacy_id ?? $user->forceFill(['legacy_id' => $legacy])->save();
                $this->counts['doctors']['existing']++;
            } else {
                $user = User::create(['name' => $name, 'password' => Hash::make(Str::random(40)), 'is_active' => false]);
                $user->forceFill(['legacy_id' => $legacy])->save();
                $user->assignRole('doctor');
                $user->branches()->sync(array_values($this->branches));
                $this->counts['doctors']['created']++;
            }
            $ids[$legacy] = $user->id;
        }

        return $ids + User::whereNotNull('legacy_id')->pluck('id', 'legacy_id')->all();
    }

    /** Upcoming bookings, in the first clinic of their branch. */
    private function appointments(array $doctors): void
    {
        $this->counts['appointments'] = ['rows' => 0, 'created' => 0, 'existing' => 0, 'errors' => 0];
        $known = Appointment::whereNotNull('legacy_id')->pluck('id', 'legacy_id')->all();
        $patients = $this->patientIds + Patient::whereNotNull('legacy_id')->pluck('id', 'legacy_id')->all();
        $clinics = Clinic::orderBy('id')->get(['id', 'branch_id'])->groupBy('branch_id')->map->first()->map->id->all();

        foreach ($this->rows('appointments') as $line => $r) {
            $this->counts['appointments']['rows']++;
            $legacy = trim($r['legacy_id'] ?? '');
            $patientId = $patients[trim($r['patient_legacy_id'] ?? '')] ?? null;
            $doctorId = $doctors[trim($r['doctor_legacy_id'] ?? '')] ?? null;
            $branchId = $this->branches[strtoupper(trim($r['branch_code'] ?? ''))] ?? null;
            $startsAt = $this->date($r['starts_at'] ?? null);
            $minutes = ctype_digit(trim($r['minutes'] ?? '')) ? max(5, (int) $r['minutes']) : 30;

            $problem = match (true) {
                $legacy === '' => 'legacy_id is required',
                ! $patientId => 'unknown patient_legacy_id '.($r['patient_legacy_id'] ?? ''),
                ! $doctorId => 'unknown doctor_legacy_id '.($r['doctor_legacy_id'] ?? ''),
                ! $branchId || ! isset($clinics[$branchId]) => 'unknown branch_code '.($r['branch_code'] ?? ''),
                ! $startsAt => 'starts_at is not a date',
                default => null,
            };
            if ($problem) {
                $this->fail('appointments', $line, $problem);

                continue;
            }
            if (isset($known[$legacy])) {
                $this->counts['appointments']['existing']++;

                continue;
            }
            $appointment = Appointment::create([
                'branch_id' => $branchId,
                'clinic_id' => $clinics[$branchId],
                'doctor_id' => $doctorId,
                'patient_id' => $patientId,
                'starts_at' => $startsAt,
                'ends_at' => $startsAt->copy()->addMinutes($minutes),
                'status' => in_array($r['status'] ?? '', ['booked', 'attended', 'cancelled', 'no_show'], true) ? $r['status'] : 'booked',
                'notes' => trim(trim($r['notes'] ?? '').' [Dentalore]'),
                'created_by' => $this->userId,
            ]);
            $appointment->forceFill(['legacy_id' => $legacy])->saveQuietly();
            $known[$legacy] = $appointment->id;
            $this->counts['appointments']['created']++;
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

    /** Each patient's carried balance; see the class comment. Amounts in pounds, negative = credit. */
    private function balances(): void
    {
        $this->counts['balances'] = ['rows' => 0, 'created' => 0, 'existing' => 0, 'errors' => 0, 'amount' => 0, 'voided' => 0];
        $patients = $this->patientIds + Patient::whereNotNull('legacy_id')->pluck('id', 'legacy_id')->all();
        $snapshot = [];

        foreach ($this->rows('balances') as $line => $r) {
            $this->counts['balances']['rows']++;
            $raw = trim($r['amount'] ?? '');
            $credit = str_starts_with($raw, '-');
            $amount = $this->piasters(ltrim($raw, '-'));
            $patientLegacy = trim($r['patient_legacy_id'] ?? '');
            $patientId = $patients[$patientLegacy] ?? null;
            $branchId = $this->branches[strtoupper(trim($r['branch_code'] ?? ''))] ?? null;
            $date = $this->date($r['date'] ?? null);

            $problem = match (true) {
                ! $patientId => 'unknown patient_legacy_id '.$patientLegacy,
                ! $branchId => 'unknown branch_code '.($r['branch_code'] ?? ''),
                ! $amount => 'amount must be a number other than zero',
                ! $date => 'date is not a date',
                isset($snapshot[$patientLegacy]) => 'patient listed twice',
                default => null,
            };
            if ($problem) {
                $this->fail('balances', $line, $problem);

                continue;
            }
            $this->counts['balances']['amount'] += $credit ? -$amount : $amount;
            $snapshot[$patientLegacy] = [
                'legacy_id' => 'balances:'.$date->toDateString().':'.$patientLegacy,
                'patient_id' => $patientId, 'branch_id' => $branchId, 'type' => $credit ? 'payment' : 'charge', 'amount' => $amount, 'date' => $date,
            ];
        }

        $keep = array_column($snapshot, 'legacy_id');
        $current = LedgerEntry::valid()->where('legacy_id', 'like', 'balances:%')->get();
        foreach ($current as $entry) {
            if (in_array($entry->legacy_id, $keep, true)) {
                continue;
            }
            // An earlier snapshot: kept in the history, no longer counted.
            $entry->update(['voided_at' => now(), 'voided_by' => $this->userId, 'void_reason' => 'تحديث رصيد Dentalore']);
            $this->counts['balances']['voided']++;
        }
        $existing = $current->pluck('legacy_id')->flip();
        foreach ($snapshot as $row) {
            if (isset($existing[$row['legacy_id']])) {
                $this->counts['balances']['existing']++;

                continue;
            }
            $entry = LedgerEntry::create([
                'patient_id' => $row['patient_id'],
                'branch_id' => $row['branch_id'],
                'type' => $row['type'],
                'amount' => $row['amount'],
                'notes' => 'رصيد سابق من Dentalore',
                'created_by' => $this->userId,
            ]);
            $entry->forceFill(['legacy_id' => $row['legacy_id'], 'created_at' => $row['date'], 'updated_at' => $row['date']])->saveQuietly();
            $this->counts['balances']['created']++;
        }
    }

    /** Net of the carried balances in the system: what patients owe minus their credit, in piasters. */
    private static function systemBalances(): int
    {
        return (int) LedgerEntry::valid()->where('legacy_id', 'like', 'balances:%')
            ->selectRaw("SUM(CASE WHEN type = 'charge' THEN amount ELSE -amount END) as net")->value('net');
    }

    /**
     * Acceptance (spec P8): the patient count and total payments must equal the old system's.
     * "source" is what the files hold; "system" is what the database holds for imported rows.
     */
    private function report(): array
    {
        $sourcePatients = $this->counts['patients']['rows'] - $this->counts['patients']['errors'];
        $systemPatients = Patient::whereNotNull('legacy_id')->count();
        $sourcePayments = $this->counts['payments']['amount'] ?? 0;
        $systemPayments = (int) LedgerEntry::where('legacy_id', 'like', 'payments:%')->sum('amount');
        $sourceCharges = $this->counts['charges']['amount'] ?? 0;
        $systemCharges = (int) LedgerEntry::where('legacy_id', 'like', 'charges:%')->sum('amount');

        $reconciliation = [
            'patients' => ['source' => $sourcePatients, 'system' => $systemPatients, 'match' => $sourcePatients === $systemPatients],
        ];
        // Payment history is optional: the center may move patients and bookings only.
        if (isset($this->counts['payments'])) {
            $reconciliation['payments'] = ['source' => $sourcePayments, 'system' => $systemPayments, 'match' => $sourcePayments === $systemPayments];
        }
        if (isset($this->counts['charges'])) {
            $reconciliation['charges'] = ['source' => $sourceCharges, 'system' => $systemCharges, 'match' => $sourceCharges === $systemCharges];
        }
        if (isset($this->counts['balances'])) {
            $sourceBalances = $this->counts['balances']['amount'];
            $systemBalances = self::systemBalances();
            $reconciliation['balances'] = ['source' => $sourceBalances, 'system' => $systemBalances, 'match' => $sourceBalances === $systemBalances];
        }
        // The acceptance check proper: Dentalore's own totals (read off its screens) against this system,
        // so rows lost while reshaping the export into CSV are caught too.
        if ($totals = $this->dentaloreTotals()) {
            $reconciliation['dentalore_patients'] = ['source' => $totals['patients'], 'system' => $systemPatients, 'match' => $totals['patients'] === $systemPatients];
            if ($totals['payments'] !== null) {
                $reconciliation['dentalore_payments'] = ['source' => $totals['payments'], 'system' => $systemPayments, 'match' => $totals['payments'] === $systemPayments];
            }
            if ($totals['balances'] !== null) {
                $systemBalances = self::systemBalances();
                $reconciliation['dentalore_balances'] = ['source' => $totals['balances'], 'system' => $systemBalances, 'match' => $totals['balances'] === $systemBalances];
            }
        }

        return [
            'dry_run' => $this->dryRun,
            'dentalore_totals' => $totals !== null,
            'counts' => $this->counts,
            'reconciliation' => $reconciliation,
            'errors' => array_slice($this->errors, 0, 200),
            'error_count' => count($this->errors),
        ];
    }

    /**
     * Optional dentalore-totals.json next to the CSVs: {"patients": 5120, "payments": "1,234,567.50"}.
     * "payments" may be left out when no payment history is moved. "balances" is the total of the
     * Patients' Balance screen (owed minus credit) when balances.csv is moved.
     *
     * @return array{patients: int, payments: ?int, balances: ?int}|null
     */
    private function dentaloreTotals(): ?array
    {
        $file = "{$this->dir}/dentalore-totals.json";
        if (! is_file($file)) {
            return null;
        }
        $data = json_decode((string) file_get_contents($file), true);
        $payments = isset($data['payments']) ? $this->piasters((string) $data['payments']) : null;
        $balances = isset($data['balances']) ? $this->piasters((string) $data['balances']) : null;
        if (! is_array($data) || ! ctype_digit((string) ($data['patients'] ?? '')) || (isset($data['payments']) && $payments === null) || (isset($data['balances']) && $balances === null)) {
            throw new RuntimeException("{$file} must look like {\"patients\": 5120, \"payments\": \"1234567.50\", \"balances\": \"3423050.01\"}");
        }

        return ['patients' => (int) $data['patients'], 'payments' => $payments, 'balances' => $balances];
    }

    public static function hasTotals(string $dir): bool
    {
        return is_file(rtrim($dir, '/').'/dentalore-totals.json');
    }

    private function has(string $file): bool
    {
        return is_file("{$this->dir}/{$file}.csv");
    }

    /** @return list<string> items separated by commas (Arabic or Latin) */
    private function list(string $value): array
    {
        return array_values(array_filter(array_map(fn ($s) => Str::limit(trim($s), 100, ''), preg_split('/[,،]/u', $value))));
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
        $value = str_replace([',', '٬', ' ', 'ج.م', 'EGP'], '', strtr(trim($value), self::DIGITS + ['٫' => '.']));
        // Pounds and piasters are read as text, never through a float (ADR 0005): "1500.5" → 150050.
        if (! preg_match('/^(\d{1,10})(?:\.(\d{1,2}))?$/', $value, $m)) {
            return null;
        }
        $piasters = (int) $m[1] * 100 + (int) str_pad($m[2] ?? '0', 2, '0');

        return $piasters > 0 ? $piasters : null;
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
