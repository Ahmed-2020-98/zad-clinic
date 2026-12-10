<?php

use App\Messaging\Channels\Channel;
use App\Messaging\Channels\WawpChannel;
use App\Messaging\Channels\WhatsAppCloudChannel;
use App\Messaging\Notifier;
use App\Models\Appointment;
use App\Models\Message;
use App\Models\Procedure;
use App\Models\TreatmentItem;
use App\Models\Visit;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    Carbon::setTestNow('2026-11-09 09:00');
    $this->doctor = makeUser('doctor', ['MN'], ['name' => 'أحمد علي']);
    $this->reception = makeUser('reception', ['MN']);
    $this->patient = makePatient(['full_name' => 'محمد سامي عبد الله حسن', 'phone' => '01012345678']);
    $this->clinic = branch('MN')->clinics()->first();
    branch('MN')->update(['phone' => '0502000000', 'address' => 'شارع الجيش', 'maps_url' => 'https://maps.app.goo.gl/zad']);
});

function bookAt(string $start, int $minutes = 30)
{
    return actingInBranch(test()->reception)->postJson('/api/appointments', [
        'clinic_id' => test()->clinic->id, 'doctor_id' => test()->doctor->id, 'patient_id' => test()->patient->id,
        'starts_at' => $start, 'ends_at' => Carbon::parse($start)->addMinutes($minutes)->format('Y-m-d H:i'),
    ])->assertCreated()->json();
}

function makeAdmin()
{
    return tap(makeUser('admin', ['MN']), fn ($u) => $u->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save());
}

function messagesOf(string $kind)
{
    return Message::where('kind', $kind)->orderBy('id')->get();
}

it('sends the confirmation now and both reminders on time (P6 acceptance)', function () {
    $appointment = bookAt('2026-11-12 10:00');

    $confirmation = messagesOf('booking_confirmation')->sole();
    expect($confirmation->status)->toBe('sent')
        ->and($confirmation->channel)->toBe('log')
        ->and($confirmation->to)->toBe('201012345678')
        ->and($confirmation->body)->toContain('أهلاً محمد')->toContain('الخميس 12 نوفمبر')->toContain('10:00')
        ->toContain('د. أحمد علي')->toContain('شارع الجيش')->not->toContain('{');

    $r24 = messagesOf('reminder_24h')->sole();
    $r2 = messagesOf('reminder_2h')->sole();
    expect($r24->status)->toBe('scheduled')->and($r24->send_at->format('Y-m-d H:i'))->toBe('2026-11-11 10:00')
        ->and($r2->send_at->format('Y-m-d H:i'))->toBe('2026-11-12 08:00')
        ->and($r24->subject_id)->toBe($appointment['id']);

    Carbon::setTestNow('2026-11-11 09:59');
    $this->artisan('messages:send')->assertSuccessful();
    expect($r24->fresh()->status)->toBe('scheduled');

    Carbon::setTestNow('2026-11-11 10:00');
    $this->artisan('messages:send')->assertSuccessful();
    expect($r24->fresh()->status)->toBe('sent')->and($r2->fresh()->status)->toBe('scheduled');

    Carbon::setTestNow('2026-11-12 08:00');
    $this->artisan('messages:send')->assertSuccessful();
    expect($r2->fresh()->status)->toBe('sent')->and($r2->fresh()->sent_at->format('H:i'))->toBe('08:00');
});

it('re-plans reminders when the appointment moves and drops them when it is cancelled', function () {
    $appointment = bookAt('2026-11-12 10:00');

    actingInBranch($this->reception)->patchJson("/api/appointments/{$appointment['id']}", ['starts_at' => '2026-11-14 12:00', 'ends_at' => '2026-11-14 12:30'])->assertOk();
    expect(messagesOf('booking_confirmation')->pluck('status')->all())->toBe(['sent', 'sent'])
        ->and(messagesOf('booking_confirmation')->last()->body)->toContain('السبت 14 نوفمبر')
        ->and(messagesOf('reminder_24h')->pluck('status')->all())->toBe(['cancelled', 'scheduled'])
        ->and(messagesOf('reminder_24h')->last()->send_at->format('Y-m-d H:i'))->toBe('2026-11-13 12:00');

    // Moving it back to the first time plans the reminders again.
    actingInBranch($this->reception)->patchJson("/api/appointments/{$appointment['id']}", ['starts_at' => '2026-11-12 10:00', 'ends_at' => '2026-11-12 10:30'])->assertOk();
    expect(messagesOf('reminder_2h')->where('status', 'scheduled')->sole()->send_at->format('Y-m-d H:i'))->toBe('2026-11-12 08:00');

    actingInBranch($this->reception)->patchJson("/api/appointments/{$appointment['id']}", ['status' => 'cancelled'])->assertOk();
    expect(Message::where('status', 'scheduled')->count())->toBe(0);
});

it('skips reminders whose time has passed and never sends a stale one', function () {
    bookAt('2026-11-09 10:30');
    expect(messagesOf('booking_confirmation'))->toHaveCount(1)
        ->and(messagesOf('reminder_24h'))->toHaveCount(0)
        ->and(messagesOf('reminder_2h'))->toHaveCount(0);

    // A change made behind the API's back is still caught when the reminder falls due.
    $appointment = bookAt('2026-11-20 10:00');
    Appointment::find($appointment['id'])->updateQuietly(['status' => 'cancelled']);
    Carbon::setTestNow('2026-11-19 10:00');
    $this->artisan('messages:send');
    expect(messagesOf('reminder_24h')->last())->status->toBe('cancelled')->error->toBe('appointment_changed');
});

it('respects opt-out, switched-off and edited templates', function () {
    $admin = makeAdmin();
    actingInBranch($admin)->patchJson('/api/message-templates/booking_confirmation', ['body' => 'حجزك يوم {date} يا {name}'])
        ->assertOk()->assertJsonPath('customized', true);
    actingInBranch($admin)->patchJson('/api/message-templates/reminder_2h', ['is_active' => false])->assertOk();
    actingInBranch($this->reception)->patchJson('/api/message-templates/reminder_24h', ['is_active' => false])->assertForbidden();

    bookAt('2026-11-12 10:00');
    expect(messagesOf('booking_confirmation')->sole()->body)->toBe('حجزك يوم الخميس 12 نوفمبر يا محمد')
        ->and(messagesOf('reminder_2h'))->toHaveCount(0)
        ->and(messagesOf('reminder_24h'))->toHaveCount(1);

    actingInBranch($admin)->patchJson('/api/message-templates/booking_confirmation', ['reset' => true])->assertJsonPath('customized', false);

    $this->patient->update(['messages_opt_out' => true]);
    bookAt('2026-11-16 10:00');
    expect(messagesOf('booking_confirmation')->last())->status->toBe('skipped')->error->toBe('opted_out');
});

it('welcomes new patients, sends aftercare, then asks for a review and a survey', function () {
    actingInBranch($this->reception)->postJson('/api/patients', ['full_name' => 'سارة محمود علي حسن', 'phone' => '01198765432', 'phone_alt' => '01298765432'])->assertCreated();
    expect(messagesOf('welcome')->sole())->status->toBe('sent')->body->toContain('سارة')->toContain('Z0');

    $extraction = Procedure::create(['name_ar' => 'خلع جراحي', 'name_en' => 'Surgical extraction', 'category' => 'surgery', 'scope' => 'tooth', 'price' => 0]);
    $filling = Procedure::create(['name_ar' => 'حشو', 'name_en' => 'Filling', 'category' => 'restorative', 'scope' => 'surface', 'price' => 0]);
    $item = fn (Procedure $p, int $tooth) => TreatmentItem::create(['patient_id' => $this->patient->id, 'branch_id' => branch('MN')->id, 'procedure_id' => $p->id, 'tooth' => $tooth, 'surfaces' => 'O', 'price' => 0, 'diagnosed_by' => $this->doctor->id, 'diagnosed_at' => now()]);
    $visit = fn () => Visit::create(['branch_id' => branch('MN')->id, 'clinic_id' => $this->clinic->id, 'doctor_id' => $this->doctor->id, 'patient_id' => $this->patient->id, 'status' => 'checked_out', 'arrived_at' => now()]);

    // First visit: two extractions → one aftercare text; closing it asks for a review two hours later.
    $first = $visit();
    $a = $item($extraction, 38);
    $b = $item($extraction, 48);
    $c = $item($filling, 16);
    foreach ([$a, $b] as $i) {
        actingInBranch($this->doctor)->postJson("/api/treatment-items/{$i->id}/complete", ['visit_id' => $first->id])->assertOk();
    }
    expect(messagesOf('aftercare.surgery')->sole()->body)->toContain('خلع جراحي');
    actingInBranch($this->doctor)->patchJson("/api/visits/{$first->id}/status", ['status' => 'completed'])->assertOk();
    expect(messagesOf('review_request')->sole())->status->toBe('scheduled')->body->toContain('https://maps.app.goo.gl/zad')
        ->and(messagesOf('review_request')->sole()->send_at->format('H:i'))->toBe('11:00');

    // Last visit: the filling (no aftercare text) finishes the plan → survey, once the admin switches it on.
    $admin = makeAdmin();
    actingInBranch($admin)->patchJson('/api/message-templates/survey', ['body' => 'رأيك يا {name}: https://forms.gle/zad', 'is_active' => true])->assertOk();
    $last = $visit();
    actingInBranch($this->doctor)->postJson("/api/treatment-items/{$c->id}/complete", ['visit_id' => $last->id])->assertOk();
    expect(Message::where('kind', 'like', 'aftercare%')->count())->toBe(1);
    actingInBranch($this->doctor)->patchJson("/api/visits/{$last->id}/status", ['status' => 'completed'])->assertOk();
    expect(messagesOf('survey')->sole()->send_at->format('Y-m-d H:i'))->toBe('2026-11-10 12:00')
        ->and(messagesOf('review_request'))->toHaveCount(1);

    // A new booking before the survey goes out means the treatment goes on: no survey.
    bookAt('2026-11-25 10:00');
    Carbon::setTestNow('2026-11-10 12:00');
    $this->artisan('messages:send');
    expect(messagesOf('survey')->sole())->status->toBe('cancelled')->error->toBe('treatment_continues')
        ->and(messagesOf('review_request')->sole()->status)->toBe('sent');
});

it('retries a failing provider, then marks the message failed', function () {
    app()->instance(Notifier::class, new Notifier(new class implements Channel
    {
        public function name(): string
        {
            return 'whatsapp';
        }

        public function send(Message $message): ?string
        {
            throw new RuntimeException('provider down');
        }
    }));

    bookAt('2026-11-12 10:00');
    $message = messagesOf('booking_confirmation')->sole();
    expect($message)->status->toBe('scheduled')->attempts->toBe(1)->error->toBe('provider down');

    foreach ([5, 15] as $minutes) {
        Carbon::setTestNow(now()->addMinutes($minutes));
        $this->artisan('messages:send');
    }
    expect($message->fresh())->status->toBe('failed')->attempts->toBe(3);

    actingInBranch($this->reception)->getJson('/api/messages?status=failed')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('counts.failed', 1);
    app()->forgetInstance(Notifier::class);
    actingInBranch($this->reception)->postJson("/api/messages/{$message->id}/retry")->assertOk();
    expect($message->fresh())->status->toBe('sent')->channel->toBe('log');
});

it('sends the Meta-approved template through the WhatsApp Cloud API', function () {
    config([
        'messaging.whatsapp.token' => 'test-token',
        'messaging.whatsapp.phone_number_id' => '1234',
        'messaging.whatsapp.templates' => ['booking_confirmation' => ['name' => 'zad_booking', 'params' => ['name', 'date', 'time']]],
    ]);
    Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.X']]])]);
    app()->instance(Notifier::class, new Notifier(new WhatsAppCloudChannel));

    bookAt('2026-11-12 10:00');

    expect(messagesOf('booking_confirmation')->sole())->status->toBe('sent')->provider_id->toBe('wamid.X');
    Http::assertSent(fn ($request) => $request->url() === 'https://graph.facebook.com/v21.0/1234/messages'
        && $request['to'] === '201012345678'
        && $request['template']['name'] === 'zad_booking'
        && $request['template']['components'][0]['parameters'][0]['text'] === 'محمد');
    // A kind with no approved template fails instead of sending free text.
    expect(messagesOf('reminder_24h')->sole()->status)->toBe('scheduled');
    Carbon::setTestNow('2026-11-11 10:00');
    $this->artisan('messages:send');
    expect(messagesOf('reminder_24h')->sole()->error)->toContain('No approved WhatsApp template');
});

function useWawp(): void
{
    config(['messaging.channel' => 'wawp', 'messaging.wawp.instance_id' => '3EB0BCB2E3D4', 'messaging.wawp.access_token' => 'test-token', 'messaging.wawp.per_minute' => 3]);
    app()->forgetInstance(Notifier::class);
}

it('sends the rendered Arabic text through Wawp', function () {
    useWawp();
    Http::fake(['api.wawp.net/v2/send/text' => Http::response(['id' => ['id' => 'MSG1', '_serialized' => 'true_201012345678@c.us_MSG1'], 'ack' => 1])]);

    bookAt('2026-11-12 10:00');

    $message = messagesOf('booking_confirmation')->sole();
    expect($message)->status->toBe('sent')->channel->toBe('wawp')->provider_id->toBe('true_201012345678@c.us_MSG1');
    Http::assertSent(fn ($request) => $request->url() === 'https://api.wawp.net/v2/send/text'
        && $request['instance_id'] === '3EB0BCB2E3D4'
        && $request['access_token'] === 'test-token'
        && $request['chatId'] === '201012345678@c.us'
        && $request['message'] === $message->body
        && str_contains($request['message'], 'محمد'));
});

it('retries a Wawp error, then marks the message failed with the reason', function () {
    useWawp();
    Http::fake(['api.wawp.net/*' => Http::response(['code' => 'invalid_session', 'message' => 'Session not found'], 404)]);

    bookAt('2026-11-12 10:00');
    $message = messagesOf('booking_confirmation')->sole();
    expect($message)->status->toBe('scheduled')->attempts->toBe(1)->error->toBe('Wawp: invalid_session Session not found');

    foreach ([5, 15] as $minutes) {
        Carbon::setTestNow(now()->addMinutes($minutes));
        $this->artisan('messages:send');
    }
    expect($message->fresh())->status->toBe('failed')->attempts->toBe(3);
});

it('waits when Wawp is rate limited without using an attempt', function () {
    useWawp();
    Http::fake(['api.wawp.net/*' => Http::response(['code' => 'rate_limit_exceeded', 'message' => 'Too many', 'retryAfter' => 40], 429)]);

    bookAt('2026-11-12 10:00');

    $message = messagesOf('booking_confirmation')->sole();
    expect($message)->status->toBe('scheduled')->attempts->toBe(0)->error->toBe('Wawp: rate_limit_exceeded Too many')
        ->and($message->send_at->equalTo(now()->addSeconds(40)))->toBeTrue();
});

it('saves the message id when Wawp answers with it as a string', function () {
    useWawp();
    // The live API's shape (the docs show an object).
    Http::fake(['api.wawp.net/*' => Http::response(['id' => 'true_201012345678@c.us_3EB0623DC56C', '_data' => ['Info' => ['IsFromMe' => true]]])]);

    bookAt('2026-11-12 10:00');

    expect(messagesOf('booking_confirmation')->sole())->status->toBe('sent')->provider_id->toBe('true_201012345678@c.us_3EB0623DC56C');
});

it('waits half an hour while the number is held by its warm-up cap, and says why', function () {
    useWawp();
    // Wawp's live answer when a new number has used up its daily allowance.
    Http::fake(['api.wawp.net/*' => Http::response([
        'status' => 'daily_cap_reached', 'code' => 'DAILY_PROTECTIVE_CAP_REACHED', 'block_category' => 'number_warmup_limit',
        'message' => 'Daily protective cap reached (30/28 messages sent today). Automatically resets at midnight.',
    ], 429)]);

    bookAt('2026-11-12 10:00');

    $message = messagesOf('booking_confirmation')->sole();
    expect($message)->status->toBe('scheduled')->attempts->toBe(0)
        ->error->toStartWith('Wawp: DAILY_PROTECTIVE_CAP_REACHED Daily protective cap reached')
        ->and($message->send_at->equalTo(now()->addMinutes(30)))->toBeTrue();
});

it('sends only the per-minute allowance on each Wawp run', function () {
    useWawp();
    config(['messaging.wawp.per_minute' => 2]);
    Http::fake(['api.wawp.net/*' => Http::response(['id' => ['id' => 'M']])]);
    foreach (range(1, 5) as $i) {
        Message::create(['patient_id' => $this->patient->id, 'branch_id' => branch('MN')->id, 'kind' => 'welcome', 'to' => '201012345678', 'body' => "رسالة {$i}", 'status' => 'scheduled', 'send_at' => now()->subMinute()]);
    }

    $this->artisan('messages:send');
    expect(Message::where('status', 'sent')->count())->toBe(2);
    $this->artisan('messages:send');
    expect(Message::where('status', 'sent')->count())->toBe(4);
});

it('shows on the health screen whether the Wawp number is linked', function () {
    useWawp();
    $admin = makeAdmin();
    Http::fake(['api.wawp.net/v2/session/info*' => Http::sequence()
        ->push(['status' => 'WORKING'])
        ->push(['status' => 'SCAN_QR_CODE'])]);

    expect(actingInBranch($admin)->getJson('/api/system/health')->assertOk()->json('checks.messages'))
        ->toMatchArray(['ok' => true, 'channel' => 'wawp', 'session' => 'WORKING']);

    Cache::forget('system:wawp-session');
    expect(actingInBranch($admin)->getJson('/api/system/health')->json('checks.messages'))
        ->toMatchArray(['ok' => false, 'session' => 'SCAN_QR_CODE']);

    config(['messaging.wawp.access_token' => null]);
    expect(WawpChannel::sessionStatus())->toBe('NOT_CONFIGURED');
});

it('normalises Egyptian numbers and keeps the log to its branch', function () {
    expect(Notifier::whatsappNumber('010 1234 5678'))->toBe('201012345678')
        ->and(Notifier::whatsappNumber('+201012345678'))->toBe('201012345678')
        ->and(Notifier::whatsappNumber('00201012345678'))->toBe('201012345678')
        ->and(Notifier::whatsappNumber('123'))->toBeNull();

    bookAt('2026-11-12 10:00');
    actingInBranch($this->reception)->getJson('/api/messages')->assertJsonPath('meta.total', 3)->assertJsonPath('data.0.status', 'scheduled');
    actingInBranch(makeUser('reception', ['MS']), 'MS')->getJson('/api/messages')->assertJsonPath('meta.total', 0);
    actingInBranch(makeUser('assistant', ['MN']))->getJson('/api/messages')->assertForbidden();
    actingInBranch($this->reception)->getJson("/api/patients/{$this->patient->id}/messages")->assertJsonCount(3);
});

it('tells the Messages screen whether messages really reach patients', function () {
    actingInBranch($this->reception)->getJson('/api/messages')->assertOk()
        ->assertJsonPath('whatsapp', ['channel' => 'log', 'session' => null]);

    useWawp();
    Cache::forget('system:wawp-session');
    Http::fake(['api.wawp.net/v2/session/info*' => Http::response(['status' => 'SCAN_QR_CODE'])]);
    actingInBranch($this->reception)->getJson('/api/messages')->assertOk()
        ->assertJsonPath('whatsapp', ['channel' => 'wawp', 'session' => 'SCAN_QR_CODE']);
});
