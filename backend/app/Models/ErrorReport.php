<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Throwable;

/**
 * P9: an error seen in the API or the dashboard. The same error is one row with a count, so a
 * bug that hits every visit shows up once, at the top, instead of flooding the list.
 */
class ErrorReport extends Model
{
    protected $fillable = ['source', 'fingerprint', 'type', 'message', 'location', 'url', 'user_id', 'count', 'first_seen_at', 'last_seen_at', 'resolved_at'];

    protected function casts(): array
    {
        return ['first_seen_at' => 'datetime', 'last_seen_at' => 'datetime', 'resolved_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Called from the exception handler; it must never throw (the database may be what failed). */
    public static function capture(Throwable $e): void
    {
        $root = base_path().DIRECTORY_SEPARATOR;
        // A request with a matched route means an HTTP call (also true under tests); otherwise a command or job.
        $request = app()->bound('request') && request()->route() ? request() : null;
        self::record(
            'api',
            $e::class,
            $e->getMessage(),
            str_replace($root, '', $e->getFile()).':'.$e->getLine(),
            $request ? $request->method().' '.$request->path() : 'console: '.implode(' ', array_slice($_SERVER['argv'] ?? [], 1, 2)),
            $request?->user()?->id,
        );
    }

    public static function record(string $source, string $type, string $message, ?string $location, ?string $url, ?int $userId): void
    {
        try {
            $message = mb_substr(trim($message) ?: '(no message)', 0, 2000);
            // Numbers and ids differ between occurrences of the same bug; leave them out of the fingerprint.
            $fingerprint = hash('sha256', $source.'|'.$type.'|'.$location.'|'.preg_replace('/\d+/', '#', mb_substr($message, 0, 300)));
            $open = self::where('fingerprint', $fingerprint)->whereNull('resolved_at')->first();
            if ($open) {
                $open->forceFill(['count' => $open->count + 1, 'last_seen_at' => now(), 'url' => $url ? mb_substr($url, 0, 500) : $open->url, 'user_id' => $userId ?? $open->user_id])->save();

                return;
            }
            self::create([
                'source' => $source, 'fingerprint' => $fingerprint, 'type' => mb_substr($type, 0, 255), 'message' => $message,
                'location' => $location ? mb_substr($location, 0, 500) : null, 'url' => $url ? mb_substr($url, 0, 500) : null,
                'user_id' => $userId, 'first_seen_at' => now(), 'last_seen_at' => now(),
            ]);
        } catch (Throwable) {
            // The normal log still has it.
        }
    }
}
