<?php

use App\Models\Appointment;
use App\Models\DoctorCompensation;
use App\Models\Expense;
use App\Models\InstallmentPlan;
use App\Models\Lab;
use App\Models\LabCase;
use App\Models\LedgerEntry;
use App\Models\Message;
use App\Models\OrthoCase;
use App\Models\Patient;
use App\Models\Procedure;
use App\Models\TreatmentItem;
use App\Models\User;
use App\Services\LegacyImport;
use App\Services\PatientAccount;
use App\Services\Performance;
use Illuminate\Support\Carbon;

beforeEach(function () {
    Carbon::setTestNow('2026-11-20 12:00');
    $this->owner = makeUser('owner', ['MN', 'MS']);
    $this->admin = makeUser('admin', ['MN', 'MS']);
    foreach ([$this->owner, $this->admin] as $u) {
        $u->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    }
    $this->doctor = makeUser('doctor', ['MN', 'MS'], ['name' => 'د. أحمد']);
    DoctorCompensation::create(['user_id' => $this->doctor->id, 'effective_from' => '2026-01-01', 'scheme' => 'percentage', 'percentage' => 2000, 'created_by' => $this->owner->id]);
});

function reportItem(Procedure $procedure, string $branch, int $price, string $at = '2026-11-10 11:00'): TreatmentItem
{
    $patient = makePatient();

    return TreatmentItem::create([
        'patient_id' => $patient->id, 'branch_id' => branch($branch)->id, 'procedure_id' => $procedure->id, 'tooth' => 11, 'surfaces' => 'O',
        'price' => $price, 'status' => 'completed', 'diagnosed_by' => test()->doctor->id, 'diagnosed_at' => $at,
        'performed_by' => test()->doctor->id, 'performed_at' => $at,
    ]);
}

it('reports revenue by case type, doctor and branch, with profit for the owner only', function () {
    $proc = fn (string $name, string $category, bool $implant = false) => Procedure::create(['name_ar' => $name, 'name_en' => $name, 'category' => $category, 'scope' => 'tooth', 'price' => 0, 'is_implant' => $implant]);
    $crown = $proc('تاج', 'prosthodontic');
    $implant = $proc('زراعة', 'surgery', true);
    $rootCanal = $proc('عصب', 'endodontic');

    $crownItem = reportItem($crown, 'MN', 400000);
    reportItem($implant, 'MN', 1500000);
    reportItem($rootCanal, 'MS', 150000);
    reportItem($rootCanal, 'MN', 150000, '2026-10-30 10:00'); // outside the period

    // The proposal example: crown 4000 − 200 discount − 1000 lab = 2800 net.
    LedgerEntry::create(['patient_id' => $crownItem->patient_id, 'branch_id' => branch('MN')->id, 'type' => 'discount', 'amount' => 20000, 'treatment_item_id' => $crownItem->id, 'created_by' => $this->admin->id]);
    LabCase::create(['patient_id' => $crownItem->patient_id, 'branch_id' => branch('MN')->id, 'lab_id' => Lab::create(['name' => 'معمل'])->id, 'treatment_item_id' => $crownItem->id, 'doctor_id' => $this->doctor->id, 'description' => 'crown', 'cost' => 100000, 'status' => 'sent', 'sent_on' => '2026-11-05', 'created_by' => $this->admin->id]);
    LedgerEntry::create(['patient_id' => $crownItem->patient_id, 'branch_id' => branch('MN')->id, 'type' => 'payment', 'amount' => 380000, 'method' => 'cash', 'created_by' => $this->admin->id]);
    Expense::create(['branch_id' => branch('MN')->id, 'category' => 'rent', 'amount' => 500000, 'spent_on' => '2026-11-01', 'method' => 'cash', 'created_by' => $this->admin->id]);

    $all = actingInBranch($this->owner)->getJson('/api/reports/overview?from=2026-11-01&to=2026-11-30&branch=all')->assertOk()->json();
    expect($all['summary'])->toMatchArray(['revenue' => 2050000, 'discounts' => 20000, 'lab' => 100000, 'net' => 1930000, 'collections' => 380000, 'procedures' => 3, 'expenses' => 500000])
        ->and(collect($all['by_category'])->pluck('net', 'category')->all())->toBe(['implant' => 1500000, 'prosthodontic' => 280000, 'endodontic' => 150000])
        ->and($all['by_doctor'][0])->toMatchArray(['cases' => 3, 'net' => 1930000, 'patients' => 3])
        ->and(collect($all['by_branch'])->pluck('net')->all())->toBe([1780000, 150000]);

    // 20% of 19,300 = 3,860 doctor pay; profit = 19,300 − 3,860 − 5,000 rent.
    expect($all['profit'])->toMatchArray(['net_revenue' => 1930000, 'doctor_pay' => 386000, 'expenses' => 500000, 'consumables' => 0, 'profit' => 1044000]);

    // One branch: Mansoura only, with its share of the doctor's pay.
    $ms = actingInBranch($this->owner, 'MS')->getJson('/api/reports/overview?from=2026-11-01&to=2026-11-30')->json();
    expect($ms['summary']['net'])->toBe(150000)->and($ms['profit']['doctor_pay'])->toBe(30000);

    // The admin sees everything but the profit; reception sees no reports.
    actingInBranch($this->admin)->getJson('/api/reports/overview?from=2026-11-01&to=2026-11-30')->assertJsonPath('profit', null);
    actingInBranch(makeUser('reception', ['MN']))->getJson('/api/reports/overview?from=2026-11-01&to=2026-11-30')->assertForbidden();

    $csv = actingInBranch($this->owner)->get('/api/reports/export?from=2026-11-01&to=2026-11-30&branch=all')->assertOk()->streamedContent();
    expect($csv)->toStartWith("\xEF\xBB\xBF")->toContain('حسب نوع الحالة')->toContain('زراعة,1,15000.00')->toContain('الربح,10440.00');
});

it('counts new ortho cases, overdue installments and no-shows in the period', function () {
    $patient = makePatient();
    OrthoCase::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'doctor_id' => $this->doctor->id, 'appliance' => 'fixed_metal', 'started_on' => '2026-11-03']);
    OrthoCase::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'doctor_id' => $this->doctor->id, 'appliance' => 'fixed_metal', 'started_on' => '2026-09-03']);
    $plan = InstallmentPlan::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'total' => 100000, 'created_by' => $this->admin->id]);
    $plan->installments()->create(['number' => 1, 'due_on' => '2026-11-01', 'amount' => 50000]);
    $plan->installments()->create(['number' => 2, 'due_on' => '2026-12-01', 'amount' => 50000]);

    $report = actingInBranch($this->admin)->getJson('/api/reports/overview?from=2026-11-01&to=2026-11-30')->json();
    expect($report['summary']['new_ortho_cases'])->toBe(1)
        ->and($report['installments_overdue'])->toBe(['count' => 1, 'amount' => 50000]);
});

function legacyFiles(array $files): string
{
    $dir = sys_get_temp_dir().'/zad-import-'.uniqid();
    mkdir($dir);
    foreach ($files as $name => $rows) {
        $h = fopen("{$dir}/{$name}.csv", 'w');
        foreach ($rows as $row) {
            fputcsv($h, $row);
        }
        fclose($h);
    }

    return $dir;
}

it('imports the old system repeatably and reconciles patients and payments (P8 acceptance)', function () {
    $dir = legacyFiles([
        'patients' => [
            ["\xEF\xBB\xBFlegacy_id", 'file_number', 'full_name', 'phone', 'phone_alt', 'birth_year', 'gender', 'notes', 'created_at'],
            ['P1', '1001', 'محمود أحمد محمد علي', '0101 234 5678', '', '1988', 'male', '', '2020-03-15'],
            ['P2', '1002', 'منى إبراهيم عبد الله', '٠١٢٢٣٤٥٦٧٨٩', '', '', 'female', 'حساسية بنسلين', '2021-07-01'],
            ['P3', '1003', '', '01000000000', '', '', '', '', ''], // no name → error
        ],
        'charges' => [
            ['legacy_id', 'patient_legacy_id', 'branch_code', 'amount', 'date', 'description'],
            ['C1', 'P1', 'MN', '4000', '2020-03-15', 'تاج زيركون'],
            ['C2', 'P2', 'MS', '1,500.50', '2021-07-01', 'حشو عصب'],
        ],
        'payments' => [
            ['legacy_id', 'patient_legacy_id', 'branch_code', 'amount', 'date', 'method', 'notes'],
            ['R1', 'P1', 'MN', '3000', '2020-03-15', 'cash', ''],
            ['R2', 'P1', 'MN', '1000', '2020-04-01', 'instapay', ''],
            ['R3', 'P2', 'MS', '1500.50', '2021-07-01', 'card', ''],
            ['R4', 'P9', 'MN', '200', '2021-07-01', 'cash', ''], // unknown patient → error
        ],
    ]);

    // Dry run: everything checked, nothing kept.
    $dry = (new LegacyImport($dir, dryRun: true))->run();
    expect($dry['counts']['patients'])->toMatchArray(['rows' => 3, 'created' => 2, 'errors' => 1])
        ->and($dry['error_count'])->toBe(2)
        ->and(Patient::count())->toBe(0);

    // A real run with bad rows saves nothing, so a failed cut-over leaves the database as it was.
    $failed = (new LegacyImport($dir))->run();
    expect($failed['saved'])->toBeFalse()->and(Patient::count())->toBe(0)->and(LedgerEntry::count())->toBe(0);

    // Dentalore's own totals: one payment was lost while reshaping the export (200 EGP short).
    file_put_contents("{$dir}/dentalore-totals.json", json_encode(['patients' => 2, 'payments' => '5,700.50']));
    $report = (new LegacyImport($dir, skipInvalid: true))->run();
    expect($report['saved'])->toBeTrue()
        ->and($report['reconciliation']['dentalore_patients']['match'])->toBeTrue()
        ->and($report['reconciliation']['dentalore_payments'])->toBe(['source' => 570050, 'system' => 550050, 'match' => false]);
    expect($report['reconciliation']['patients'])->toBe(['source' => 2, 'system' => 2, 'match' => true])
        ->and($report['reconciliation']['payments'])->toBe(['source' => 550050, 'system' => 550050, 'match' => true])
        ->and($report['reconciliation']['charges']['match'])->toBeTrue()
        ->and($report['errors'])->toBe(['patients.csv line 4: legacy_id and full_name are required', 'payments.csv line 5: unknown patient_legacy_id P9']);

    $mahmoud = Patient::where('legacy_id', 'P1')->sole();
    expect($mahmoud)->phone->toBe('01012345678')->legacy_file_number->toBe('1001')->birth_year->toBe(1988)
        ->and($mahmoud->created_at->toDateString())->toBe('2020-03-15')
        ->and(Patient::where('legacy_id', 'P2')->sole()->phone)->toBe('01223456789');

    // Balances come out right: P1 was charged 4000 and paid 4000.
    actingInBranch($this->admin)->getJson("/api/patients/{$mahmoud->id}/ledger")->assertJsonPath('account.balance', 0);
    // Reports for the old months show the imported charges as revenue of their own case type.
    $march = actingInBranch($this->owner)->getJson('/api/reports/overview?from=2020-03-01&to=2020-03-31&branch=all')->json();
    expect($march['summary'])->toMatchArray(['revenue' => 400000, 'net' => 400000, 'legacy_charges' => 400000, 'collections' => 300000])
        ->and($march['by_category'])->toBe([['cases' => 1, 'revenue' => 400000, 'discounts' => 0, 'lab' => 0, 'net' => 400000, 'category' => 'legacy']])
        ->and($march['by_branch'][0])->toMatchArray(['branch_id' => branch('MN')->id, 'cases' => 1, 'net' => 400000])
        ->and($march['by_doctor'])->toBe([]);

    // Staff can still find patients by their old file number.
    actingInBranch($this->admin)->getJson('/api/patients?q=1002')->assertJsonPath('data.0.legacy_file_number', '1002');
    // Nobody was messaged about imported data.
    expect(Message::count())->toBe(0);

    // Imported payments are recorded under the importer but count as nobody's work.
    $owner = User::role('owner')->first();
    expect(LedgerEntry::where('type', 'payment')->value('created_by'))->toBe($owner->id)
        ->and((new Performance(branch('MN')->id, Carbon::parse('2020-01-01'), Carbon::parse('2021-12-31')))->work($owner)['payments_total'])->toBe(0);

    // Running it again adds nothing.
    $again = (new LegacyImport($dir, skipInvalid: true))->run();
    expect($again['counts']['patients']['created'])->toBe(0)->and($again['counts']['payments']['created'])->toBe(0)
        ->and(LedgerEntry::count())->toBe(5)
        ->and($again['reconciliation']['payments']['match'])->toBeTrue();

    $this->artisan('import:legacy', ['dir' => $dir, '--dry-run' => true])->assertFailed(); // errors present
    unlink("{$dir}/dentalore-totals.json");
    $this->artisan('import:legacy', ['dir' => $dir])->expectsOutputToContain('dentalore-totals.json')->assertFailed();
});

it('parses old-system amounts to piasters without floats', function () {
    $dir = legacyFiles([
        'patients' => [['legacy_id', 'full_name'], ['P1', 'محمود أحمد محمد علي']],
        'charges' => [['legacy_id', 'patient_legacy_id', 'branch_code', 'amount', 'date']],
        'payments' => [
            ['legacy_id', 'patient_legacy_id', 'branch_code', 'amount', 'date', 'method'],
            ['R1', 'P1', 'MN', '0.29', '2021-01-01', 'cash'],      // 0.29 * 100 is 28.999… as a float
            ['R2', 'P1', 'MN', '١٬٢٣٤.٥', '2021-01-01', 'cash'],  // Arabic digits, one decimal
            ['R3', 'P1', 'MN', '1,000.555', '2021-01-01', 'cash'], // three decimals: rejected
        ],
    ]);
    $report = (new LegacyImport($dir, skipInvalid: true))->run();
    expect(LedgerEntry::orderBy('id')->pluck('amount')->all())->toBe([29, 123450])
        ->and($report['errors'])->toBe(['payments.csv line 4: amount must be a positive number']);
});

it('imports patients, the price list, doctors and upcoming bookings without payment history', function () {
    Procedure::create(['name_ar' => 'علاج جذور', 'name_en' => 'Root canal', 'category' => 'endodontic', 'scope' => 'tooth', 'price' => 180000]);
    Procedure::create(['name_ar' => 'خلع عادي', 'name_en' => 'Extraction', 'category' => 'surgery', 'scope' => 'tooth', 'price' => 40000]);
    $owner = User::role('owner')->first();

    $dir = legacyFiles([
        'patients' => [
            ['legacy_id', 'file_number', 'full_name', 'phone', 'address', 'occupation', 'allergies'],
            ['g-1', '2402', 'سلمى كريم فؤاد ناصر', '01000000077', 'منية النصر', 'طالبة', 'بنسلين، بنج'],
            ['g-2', '2402', 'اسم تاني بنفس الرقم', '01000000099', '', '', ''], // Dentalore reuses file numbers
        ],
        'procedures' => [
            ['legacy_id', 'name_ar', 'name_en', 'category', 'scope', 'price', 'is_implant', 'keep_price'],
            ['p-1', 'علاج جذور', 'عصب كامل', 'endodontic', 'tooth', '1800.00', '0', '1'], // ours, real price kept
            ['p-2', 'خلع عادي', 'خلع عادي', 'surgery', 'tooth', '350.00', '0', '0'],      // Dentalore price wins
            ['p-3', 'زراعة كوري', 'زراعة كوري', 'surgery', 'tooth', '9000.00', '1', '0'],
            ['p-4', 'GA', 'GA', 'pediatric', 'mouth', '0.00', '0', '0'],
        ],
        'doctors' => [['legacy_id', 'name'], ['Dr.Seif Elislam', 'Dr.Seif Elislam'], ['Dr.Owner', $owner->name]],
        'appointments' => [
            ['legacy_id', 'patient_legacy_id', 'doctor_legacy_id', 'branch_code', 'starts_at', 'minutes', 'status', 'notes'],
            ['a-1', 'g-1', 'Dr.Seif Elislam', 'MN', now()->addDay()->setTime(16, 0)->toDateTimeString(), '60', 'booked', ''],
            ['a-2', 'g-2', 'Dr.Owner', 'MS', now()->addDays(2)->setTime(18, 30)->toDateTimeString(), '30', 'booked', ''],
        ],
    ]);

    $report = (new LegacyImport($dir))->run();
    expect($report['saved'])->toBeTrue()
        ->and($report['error_count'])->toBe(0)
        ->and(array_keys($report['reconciliation']))->toBe(['patients']);

    $salma = Patient::where('legacy_id', 'g-1')->first();
    expect($salma->allergies)->toBe(['بنسلين', 'بنج'])
        ->and($salma->has_allergies)->toBeTrue()
        ->and($salma->occupation)->toBe('طالبة')
        ->and(Patient::where('legacy_file_number', '2402')->count())->toBe(2)
        ->and(Patient::where('legacy_id', 'g-2')->value('has_allergies'))->toBeNull();

    expect(Procedure::where('name_ar', 'علاج جذور')->value('price'))->toBe(180000)
        ->and(Procedure::where('name_ar', 'خلع عادي')->value('price'))->toBe(35000)
        ->and(Procedure::where('legacy_id', 'p-3')->first()->only(['price', 'is_implant', 'is_active']))->toBe(['price' => 900000, 'is_implant' => true, 'is_active' => true])
        ->and(Procedure::where('legacy_id', 'p-4')->value('price'))->toBe(0);

    $seif = User::where('legacy_id', 'Dr.Seif Elislam')->first();
    expect($seif->is_active)->toBeFalse()
        ->and($seif->hasRole('doctor'))->toBeTrue()
        ->and($seif->branches()->count())->toBe(2)
        ->and(User::where('legacy_id', 'Dr.Owner')->value('id'))->toBe($owner->id); // matched by name, not duplicated

    $booking = Appointment::where('legacy_id', 'a-2')->first();
    expect($booking->doctor_id)->toBe($owner->id)
        ->and($booking->branch->code)->toBe('MS')
        ->and($booking->ends_at->diffInMinutes($booking->starts_at, true))->toEqual(30)
        ->and(Message::count())->toBe(0);

    // A rerun adds nothing.
    $again = (new LegacyImport($dir))->run();
    expect($again['counts']['appointments']['created'])->toBe(0)
        ->and($again['counts']['doctors']['created'])->toBe(0)
        ->and($again['counts']['procedures']['created'])->toBe(0)
        ->and(Appointment::count())->toBe(2);
});

it('carries each patient balance from Dentalore without counting it as revenue or cash', function () {
    $patients = [['legacy_id', 'file_number', 'full_name', 'phone', 'phone_alt', 'birth_year', 'gender', 'notes', 'created_at'],
        ['P1', '1001', 'مريض عليه فلوس', '01012345678', '', '', '', '', ''],
        ['P2', '1002', 'مريض ليه رصيد', '01112345678', '', '', '', '', ''],
        ['P3', '1003', 'مريض خلّص', '01212345678', '', '', '', '', '']];
    $balances = fn (array $rows) => [['patient_legacy_id', 'branch_code', 'amount', 'date'], ...$rows];
    $dir = legacyFiles(['patients' => $patients, 'balances' => $balances([
        ['P1', 'MN', '1,050.50', '2026-11-20'],
        ['P2', 'MN', '-700', '2026-11-20'],
    ])]);
    file_put_contents("{$dir}/dentalore-totals.json", json_encode(['patients' => 3, 'balances' => '350.50']));

    $this->artisan('import:legacy', ['dir' => $dir])->assertSuccessful();

    $account = fn (string $legacy) => (new PatientAccount(Patient::where('legacy_id', $legacy)->sole()))->summary();
    expect($account('P1'))->toMatchArray(['balance' => 105050, 'credit' => 0])
        ->and($account('P2'))->toMatchArray(['balance' => -70000, 'credit' => 70000])
        ->and($account('P3')['balance'])->toBe(0)
        ->and(LedgerEntry::where('legacy_id', 'balances:2026-11-20:P1')->sole()->notes)->toBe('رصيد سابق من Dentalore');

    // Carried over, never earned or collected here.
    $summary = actingInBranch($this->owner)->getJson('/api/reports/overview?from=2026-11-01&to=2026-11-30&branch=all')->assertOk()->json('summary');
    expect($summary)->toMatchArray(['revenue' => 0, 'collections' => 0]);
    actingInBranch($this->admin)->getJson('/api/cashbox?date=2026-11-20')->assertOk()->assertJsonPath('payments', 0)->assertJsonCount(0, 'entries');

    // Running the same snapshot again adds nothing.
    $this->artisan('import:legacy', ['dir' => $dir])->assertSuccessful();
    expect(LedgerEntry::where('legacy_id', 'like', 'balances:%')->count())->toBe(2);

    // Cut-over day: a newer snapshot replaces the old one, which stays in the history voided.
    Carbon::setTestNow('2026-12-01 09:00');
    $later = legacyFiles(['patients' => $patients, 'balances' => $balances([
        ['P1', 'MN', '400', '2026-12-01'],
        ['P3', 'MN', '250', '2026-12-01'],
    ])]);
    file_put_contents("{$later}/dentalore-totals.json", json_encode(['patients' => 3, 'balances' => '650']));
    $this->artisan('import:legacy', ['dir' => $later])->expectsOutputToContain('earlier snapshot voided: 2')->assertSuccessful();

    expect($account('P1')['balance'])->toBe(40000)
        ->and($account('P2')['balance'])->toBe(0)
        ->and($account('P3')['balance'])->toBe(25000)
        ->and(LedgerEntry::where('legacy_id', 'like', 'balances:2026-11-20:%')->whereNotNull('voided_at')->pluck('void_reason')->unique()->all())->toBe(['تحديث رصيد Dentalore']);
});

it('refuses balances that do not match Dentalore or name an unknown patient', function () {
    $patients = [['legacy_id', 'file_number', 'full_name', 'phone', 'phone_alt', 'birth_year', 'gender', 'notes', 'created_at'],
        ['P1', '1001', 'مريض', '01012345678', '', '', '', '', '']];
    $dir = legacyFiles(['patients' => $patients, 'balances' => [['patient_legacy_id', 'branch_code', 'amount', 'date'], ['P1', 'MN', '1000', '2026-11-20']]]);
    file_put_contents("{$dir}/dentalore-totals.json", json_encode(['patients' => 1, 'balances' => '999']));
    $this->artisan('import:legacy', ['dir' => $dir])->assertFailed();

    $unknown = legacyFiles(['patients' => $patients, 'balances' => [['patient_legacy_id', 'branch_code', 'amount', 'date'], ['P1', 'MN', '1000', '2026-11-20'], ['P9', 'MN', '50', '2026-11-20']]]);
    file_put_contents("{$unknown}/dentalore-totals.json", json_encode(['patients' => 1, 'balances' => '1050']));
    $this->artisan('import:legacy', ['dir' => $unknown])->expectsOutputToContain('unknown patient_legacy_id P9')->assertFailed();

    expect(LedgerEntry::where('legacy_id', 'like', 'balances:%')->count())->toBe(0);
});
