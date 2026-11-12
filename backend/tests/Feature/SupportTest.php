<?php

use App\Http\Controllers\Api\SystemController;
use App\Models\ErrorReport;
use App\Models\Message;
use App\Models\SupportTicket;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Route;

beforeEach(function () {
    $this->admin = makeUser('admin', ['MN', 'MS']);
    $this->admin->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();
    $this->reception = makeUser('reception', ['MN']);
});

it('lets anyone report a problem and the admin answer it (P9)', function () {
    $other = makeUser('assistant', ['MN']);
    actingInBranch($other)->postJson('/api/support-tickets', ['kind' => 'question', 'message' => 'إزاي أصرف من المخزن؟'])->assertCreated();

    $ticket = actingInBranch($this->reception)->postJson('/api/support-tickets', [
        'kind' => 'problem', 'message' => 'الإيصال بيطبع فاضي', 'page' => '/cashbox', 'meta' => ['viewport' => '390x844'],
    ])->assertCreated()->assertJsonPath('branch.code', 'MN')->json();

    // Staff see their own reports only; the admin sees everyone's, open first.
    actingInBranch($this->reception)->getJson('/api/support-tickets')->assertJsonCount(1, 'data')->assertJsonPath('counts.open', 1);
    actingInBranch($this->admin)->getJson('/api/support-tickets')->assertJsonCount(2, 'data')->assertJsonPath('counts.open', 2);

    actingInBranch($this->reception)->patchJson("/api/support-tickets/{$ticket['id']}", ['status' => 'done'])->assertForbidden();
    actingInBranch($this->admin)->patchJson("/api/support-tickets/{$ticket['id']}", ['status' => 'done', 'reply' => 'اتصلح، جربي تاني'])
        ->assertOk()->assertJsonPath('replier.id', $this->admin->id);

    $done = SupportTicket::find($ticket['id']);
    expect($done->resolved_at)->not->toBeNull()->and($done->meta)->toBe(['viewport' => '390x844']);
    actingInBranch($this->reception)->getJson('/api/support-tickets')->assertJsonPath('data.0.reply', 'اتصلح، جربي تاني');

    actingInBranch($this->reception)->postJson('/api/support-tickets', ['kind' => 'bug', 'message' => 'x'])->assertJsonValidationErrors(['kind', 'message']);
});

it('records server and screen errors once with a count, and shows system health to the admin only', function () {
    Route::middleware('api')->get('/api/_boom/{id}', fn ($id) => throw new RuntimeException("Order {$id} broke"));
    $this->get('/api/_boom/1')->assertStatus(500);
    $this->get('/api/_boom/2')->assertStatus(500);
    $this->getJson('/api/patients/999999')->assertStatus(401); // auth errors are not bugs

    $error = ErrorReport::sole();
    expect($error)->source->toBe('api')->type->toBe(RuntimeException::class)->count->toBe(2)->url->toBe('GET api/_boom/2')
        ->and($error->location)->toStartWith('tests/Feature/SupportTest.php:');

    actingInBranch($this->reception)->postJson('/api/client-errors', ['message' => 'Cannot read properties of undefined', 'type' => 'TypeError', 'url' => '/reports'])->assertNoContent();
    expect(ErrorReport::where('source', 'dashboard')->value('user_id'))->toBe($this->reception->id);

    Cache::forever(SystemController::HEARTBEAT, now()->subMinute()->toIso8601String());
    Message::create(['patient_id' => makePatient()->id, 'branch_id' => branch('MN')->id, 'kind' => 'reminder', 'channel' => 'log', 'to' => '01000000000', 'body' => 'x', 'status' => 'failed', 'send_at' => now()]);
    actingInBranch($this->reception)->getJson('/api/system/health')->assertForbidden();
    $health = actingInBranch($this->admin)->getJson('/api/system/health')->assertOk()->json();
    expect($health['checks']['scheduler']['ok'])->toBeTrue()
        ->and($health['checks']['messages'])->toMatchArray(['ok' => false, 'failed_7d' => 1])
        ->and($health['errors_open'])->toBe(2);

    actingInBranch($this->admin)->patchJson("/api/system/errors/{$error->id}")->assertOk();
    expect(ErrorReport::whereNull('resolved_at')->count())->toBe(1);

    // The same bug after it was marked fixed comes back as a new row.
    $this->get('/api/_boom/3')->assertStatus(500);
    expect(ErrorReport::where('type', RuntimeException::class)->count())->toBe(2);
});
