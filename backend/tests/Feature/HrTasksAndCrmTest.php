<?php

use App\Models\EmployeeContract;
use App\Models\Lead;
use App\Models\LedgerEntry;
use App\Models\Message;
use App\Models\Patient;
use App\Models\Task;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Carbon::setTestNow('2026-11-10 09:00'); // a Tuesday
    $this->admin = makeUser('admin', ['MN', 'MS']);
    $this->admin->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    $this->reception = makeUser('reception', ['MN'], ['name' => 'استقبال']);
    $this->assistant = makeUser('assistant', ['MN'], ['name' => 'مساعدة']);
});

it('runs a recurring task through received → started → done, once per day', function () {
    actingInBranch($this->admin)->postJson('/api/task-templates', [
        'title' => 'تعقيم الأدوات', 'assignee_id' => $this->assistant->id, 'recurrence' => 'daily', 'priority' => 'high',
    ])->assertCreated();
    actingInBranch($this->admin)->postJson('/api/task-templates', [
        'title' => 'جرد الثلاجة', 'assignee_id' => $this->assistant->id, 'recurrence' => 'weekly', 'weekday' => 4,
    ])->assertCreated();
    actingInBranch($this->admin)->postJson('/api/task-templates', ['title' => 'x', 'assignee_id' => makeUser('reception', ['MS'])->id, 'recurrence' => 'daily'])
        ->assertJsonValidationErrors('assignee_id');

    // Tuesday: only the daily task; listing twice does not duplicate it.
    actingInBranch($this->assistant)->getJson('/api/tasks')->assertJsonCount(1);
    $task = actingInBranch($this->assistant)->getJson('/api/tasks')->assertJsonCount(1)->json('0');
    expect($task)->title->toBe('تعقيم الأدوات')->status->toBe('assigned')->priority->toBe('high');

    $move = fn (string $status) => actingInBranch($this->assistant)->patchJson("/api/tasks/{$task['id']}/status", ['status' => $status]);
    $move('received')->assertOk()->assertJsonPath('status', 'received');
    $move('received')->assertJsonValidationErrors('status'); // only forward
    $move('started')->assertOk();
    $move('done')->assertOk()->assertJsonPath('status', 'done');
    expect(Task::find($task['id']))->received_at->not->toBeNull()->started_at->not->toBeNull()->done_at->not->toBeNull();
    $move('cancelled')->assertStatus(422);

    // Someone else's task cannot be moved.
    actingInBranch($this->reception)->patchJson("/api/tasks/{$task['id']}/status", ['status' => 'done'])->assertForbidden();

    // Thursday brings the weekly one too; the nightly command makes them.
    Carbon::setTestNow('2026-11-12 00:05');
    $this->artisan('tasks:generate')->assertSuccessful();
    expect(Task::whereDate('due_on', '2026-11-12')->pluck('title')->sort()->values()->all())->toBe(['تعقيم الأدوات', 'جرد الثلاجة']);
});

it('keeps unfinished work on the list and reports performance', function () {
    $make = fn (string $due) => Task::create(['branch_id' => branch('MN')->id, 'title' => "مهمة {$due}", 'assignee_id' => $this->reception->id, 'due_on' => $due, 'created_by' => $this->admin->id]);
    $late = $make('2026-11-03');
    $onTime = $make('2026-11-05');
    $make('2026-11-08'); // never done → overdue
    $make('2026-11-10'); // today, open

    Carbon::setTestNow('2026-11-05 15:00');
    $onTime->update(['status' => 'done', 'done_at' => now()]);
    Carbon::setTestNow('2026-11-06 10:00');
    $late->update(['status' => 'done', 'done_at' => now()]);
    Carbon::setTestNow('2026-11-10 09:00');

    // Today's list: today's task plus the overdue one, not the finished ones.
    $titles = collect(actingInBranch($this->reception)->getJson('/api/tasks')->json())->pluck('title')->all();
    expect($titles)->toBe(['مهمة 2026-11-08', 'مهمة 2026-11-10']);

    // Work recorded under the reception's name.
    $patient = makePatient(['created_by' => $this->reception->id]);
    LedgerEntry::create(['patient_id' => $patient->id, 'branch_id' => branch('MN')->id, 'type' => 'payment', 'amount' => 50000, 'method' => 'cash', 'created_by' => $this->reception->id]);

    $report = actingInBranch($this->admin)->getJson("/api/staff/{$this->reception->id}?month=2026-11")->assertOk()->json('performance');
    expect($report['tasks'])->toMatchArray(['total' => 4, 'done' => 2, 'done_on_time' => 1, 'done_late' => 1, 'overdue' => 1, 'completion_rate' => 5000, 'on_time_rate' => 2500])
        ->and($report['work'])->toMatchArray(['patients_registered' => 1, 'payments_count' => 1, 'payments_total' => 50000]);

    $row = collect(actingInBranch($this->admin)->getJson('/api/staff?month=2026-11')->json())->firstWhere('id', $this->reception->id);
    expect($row['tasks']['done'])->toBe(2);
    actingInBranch($this->reception)->getJson('/api/staff')->assertForbidden();
});

it('keeps the employee file and contract history', function () {
    Storage::fake('local');
    actingInBranch($this->admin)->putJson("/api/staff/{$this->reception->id}/profile", ['job_title' => 'موظفة استقبال', 'national_id' => '29901011234567', 'hired_on' => '2026-01-01'])
        ->assertOk()->assertJsonPath('job_title', 'موظفة استقبال');
    actingInBranch($this->admin)->putJson("/api/staff/{$this->reception->id}/profile", ['national_id' => '123'])->assertJsonValidationErrors('national_id');

    actingInBranch($this->admin)->postJson("/api/staff/{$this->reception->id}/contracts", ['type' => 'full_time', 'starts_on' => '2026-01-01', 'salary' => 600000])->assertCreated();
    $second = actingInBranch($this->admin)->post("/api/staff/{$this->reception->id}/contracts", [
        'type' => 'full_time', 'starts_on' => '2026-11-01', 'salary' => 700000,
        'document' => UploadedFile::fake()->create('عقد.pdf', 200, 'application/pdf'),
    ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('state', 'active')->assertJsonPath('has_document', true)->json();

    // The first contract was closed the day before the new one.
    $contracts = EmployeeContract::where('user_id', $this->reception->id)->orderBy('starts_on')->get();
    expect($contracts[0]->ends_on->toDateString())->toBe('2026-10-31')->and($contracts[0]->state)->toBe('ended');

    // Browsers read the UTF-8 name (filename*); filename= is only an ASCII fallback.
    $disposition = actingInBranch($this->admin)->get("/api/contracts/{$second['id']}/document")->assertOk()->headers->get('content-disposition');
    expect($disposition)->toContain("filename*=utf-8''".rawurlencode('عقد.pdf'));
    actingInBranch($this->admin)->getJson("/api/staff/{$this->reception->id}")->assertJsonCount(2, 'contracts')->assertJsonMissingPath('contracts.0.document_path');

    // The Monyet El-Nasr reception is not in the Mansoura staff list.
    actingInBranch($this->admin, 'MS')->getJson("/api/staff/{$this->reception->id}")->assertNotFound();

    // Spec: the admin manages everyone but the owner and admins; only the owner opens their files.
    $owner = makeUser('owner', ['MN', 'MS']);
    $owner->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    $otherAdmin = makeUser('admin', ['MN']);
    actingInBranch($this->admin)->getJson("/api/staff/{$owner->id}")->assertForbidden();
    actingInBranch($this->admin)->postJson("/api/staff/{$otherAdmin->id}/contracts", ['type' => 'full_time', 'starts_on' => '2026-01-01', 'salary' => 900000])->assertForbidden();
    expect(collect(actingInBranch($this->admin)->getJson('/api/staff')->json())->pluck('id'))->not->toContain($owner->id)->not->toContain($otherAdmin->id);
    actingInBranch($owner)->putJson("/api/staff/{$otherAdmin->id}/profile", ['job_title' => 'مدير الفرع'])->assertOk();
    expect(collect(actingInBranch($owner)->getJson('/api/staff')->json())->pluck('id'))->toContain($otherAdmin->id);
});

it('adds a lead by hand, converts it to a patient and closes it when booked', function () {
    $doctor = makeUser('doctor', ['MN']);
    $lead = actingInBranch($this->reception)->postJson('/api/leads', [
        'name' => 'منى سامي', 'phone' => '01099990000', 'source' => 'facebook', 'service' => 'تقويم',
    ])->assertCreated()->json();

    actingInBranch($this->reception)->postJson("/api/leads/{$lead['id']}/convert", ['full_name' => 'منى سامي عبد الله علي'])
        ->assertCreated()->assertJsonPath('existing', false)->assertJsonPath('lead.status', 'contacted');
    $patient = Patient::where('phone', '01099990000')->sole();
    expect($patient->referral_source)->toBe('facebook')->and($patient->notes)->toBe('تقويم')
        ->and(Message::where('kind', 'welcome')->where('patient_id', $patient->id)->exists())->toBeTrue();

    // Converting again links the same patient.
    actingInBranch($this->reception)->postJson("/api/leads/{$lead['id']}/convert", ['full_name' => 'x'])->assertOk()->assertJsonPath('existing', true);

    // The same patient also asked the Mansoura branch; a booking in Monyet El-Nasr leaves that lead open.
    $msLead = Lead::create(['branch_id' => branch('MS')->id, 'name' => 'منى', 'phone' => '01099990000', 'source' => 'phone', 'status' => 'contacted', 'patient_id' => $patient->id]);

    actingInBranch($this->reception)->postJson('/api/appointments', [
        'clinic_id' => branch('MN')->clinics()->first()->id, 'doctor_id' => $doctor->id, 'patient_id' => $patient->id,
        'starts_at' => '2026-11-12 10:00', 'ends_at' => '2026-11-12 10:30',
    ])->assertCreated();
    expect(Lead::find($lead['id'])->status)->toBe('booked')->and($msLead->fresh()->status)->toBe('contacted');

    actingInBranch($this->reception)->patchJson("/api/leads/{$lead['id']}", ['status' => 'lost'])->assertJsonValidationErrors('lost_reason');
});

it('reports which source brings bookings', function () {
    $add = fn (string $source, string $status) => Lead::create(['branch_id' => branch('MN')->id, 'name' => 'x', 'phone' => '0100'.random_int(1000000, 9999999), 'source' => $source, 'status' => $status]);
    $add('facebook', 'booked');
    $add('facebook', 'booked');
    $add('facebook', 'lost');
    $add('website', 'new');
    Lead::create(['branch_id' => branch('MS')->id, 'name' => 'y', 'phone' => '01011112222', 'source' => 'facebook', 'status' => 'booked']);

    $report = actingInBranch($this->reception)->getJson('/api/leads/report?from=2026-11-01&to=2026-11-30')->assertOk()->json();
    expect($report['leads'][0])->toMatchArray(['source' => 'facebook', 'total' => 3, 'booked' => 2, 'lost' => 1, 'conversion' => 6666])
        ->and($report['totals'])->toMatchArray(['leads' => 4, 'booked' => 2]);

    actingInBranch($this->reception)->getJson('/api/leads?status=new')->assertJsonPath('meta.total', 1)->assertJsonPath('counts.booked', 2);
});

it('keeps a shared directory of suppliers and technicians', function () {
    actingInBranch($this->reception)->postJson('/api/contacts', ['kind' => 'technician', 'name' => 'م. حسام', 'phone' => '01222223333', 'specialty' => 'صيانة كراسي'])->assertCreated();
    actingInBranch($this->reception)->postJson('/api/contacts', ['kind' => 'supplier', 'name' => 'شركة النور', 'phone' => '0502223344', 'company' => 'النور للمستلزمات'])->assertCreated();
    actingInBranch($this->reception)->postJson('/api/contacts', ['kind' => 'supplier', 'name' => 'x', 'phone' => 'abc'])->assertJsonValidationErrors('phone');

    actingInBranch($this->assistant)->getJson('/api/contacts?q=كراسي')->assertOk()->assertJsonCount(1)->assertJsonPath('0.name', 'م. حسام');
    actingInBranch(makeUser('reception', ['MS']), 'MS')->getJson('/api/contacts?kind=supplier')->assertJsonCount(1);
    actingInBranch($this->assistant)->postJson('/api/contacts', ['kind' => 'other', 'name' => 'x', 'phone' => '01000000000'])->assertForbidden();
});
