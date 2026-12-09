<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Messaging\Channels\WawpChannel;
use App\Models\ErrorReport;
use App\Models\Message;
use App\Models\SupportTicket;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * P9: is the system healthy? One screen for the owner and admin during the support weeks:
 * last backup, the scheduler, the queue, failed messages, open errors and open reports.
 */
class SystemController extends Controller
{
    public const HEARTBEAT = 'system:scheduler-heartbeat';

    public function health(): array
    {
        $backups = collect(glob(storage_path('app/backups/zad-*.sql.gz')) ?: [])
            ->map(fn ($f) => ['name' => basename($f), 'at' => Carbon::createFromTimestamp(filemtime($f)), 'size' => filesize($f)])
            ->sortByDesc('at')->values();
        $last = $backups->first();
        $beat = Cache::get(self::HEARTBEAT);
        $oldestJob = Schema::hasTable('jobs') ? DB::table('jobs')->min('created_at') : null;

        $checks = [
            'backup' => [
                'ok' => $last && $last['at']->gt(now()->subHours(26)),
                'last' => $last, 'count' => $backups->count(),
            ],
            'scheduler' => [
                'ok' => $beat && Carbon::parse($beat)->gt(now()->subMinutes(5)),
                'last' => $beat,
            ],
            'queue' => [
                'ok' => ! $oldestJob || $oldestJob > now()->subMinutes(15)->getTimestamp(),
                'pending' => Schema::hasTable('jobs') ? DB::table('jobs')->count() : 0,
                'oldest' => $oldestJob ? Carbon::createFromTimestamp($oldestJob) : null,
                'failed' => Schema::hasTable('failed_jobs') ? DB::table('failed_jobs')->count() : 0,
            ],
            'messages' => [
                'ok' => ! Message::where('status', 'failed')->where('updated_at', '>=', now()->subDay())->exists(),
                'failed_7d' => Message::where('status', 'failed')->where('updated_at', '>=', now()->subDays(7))->count(),
                'channel' => config('messaging.channel'),
                'session' => $this->whatsappSession(),
            ],
        ];
        $checks['messages']['ok'] = $checks['messages']['ok'] && in_array($checks['messages']['session'], [null, 'WORKING'], true);
        $checks['queue']['ok'] = $checks['queue']['ok'] && $checks['queue']['failed'] === 0;

        return [
            'checks' => $checks,
            'errors' => ErrorReport::with('user:id,name')->whereNull('resolved_at')->orderByDesc('last_seen_at')->limit(50)->get(),
            'errors_open' => ErrorReport::whereNull('resolved_at')->count(),
            'tickets_open' => SupportTicket::where('status', '!=', 'done')->count(),
            'app' => [
                'environment' => app()->environment(),
                'php' => PHP_VERSION,
                'laravel' => app()->version(),
                'timezone' => config('app.timezone'),
                'disk_free' => @disk_free_space(storage_path()) ?: null,
                'now' => now(),
            ],
        ];
    }

    /**
     * Is the center's number still linked in Wawp? WORKING when it is; SCAN_QR_CODE, STOPPED,
     * FAILED or BANNED when not; UNREACHABLE when Wawp did not answer. Null for other channels.
     */
    private function whatsappSession(): ?string
    {
        if (config('messaging.channel') !== 'wawp') {
            return null;
        }

        return Cache::remember('system:wawp-session', now()->addMinutes(5), fn () => WawpChannel::sessionStatus() ?? 'UNREACHABLE');
    }

    public function resolveError(ErrorReport $error): ErrorReport
    {
        $error->update(['resolved_at' => now()]);

        return $error;
    }

    /** Errors the dashboard caught on screen (its error boundary posts here). */
    public function clientError(Request $request): Response
    {
        $data = $request->validate([
            'message' => ['required', 'string', 'max:2000'],
            'type' => ['nullable', 'string', 'max:255'],
            'location' => ['nullable', 'string', 'max:500'],
            'url' => ['nullable', 'string', 'max:500'],
        ]);
        ErrorReport::record('dashboard', $data['type'] ?? 'Error', $data['message'], $data['location'] ?? null, $data['url'] ?? null, $request->user()->id);

        return response()->noContent();
    }
}
