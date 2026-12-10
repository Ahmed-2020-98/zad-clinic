<?php

namespace App\Messaging\Channels;

use App\Models\Message;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

/**
 * WhatsApp through Wawp (ADR 0009): the center's number is linked by QR and the message goes out
 * as the same Arabic text the dashboard shows, with no Meta template. Docs: api.wawp.net/en/docs.
 */
class WawpChannel implements Channel
{
    public function name(): string
    {
        return 'wawp';
    }

    public function send(Message $message): ?string
    {
        [$baseUrl, $instance, $token] = self::credentials();

        $response = Http::timeout(15)->acceptJson()->asJson()->post("{$baseUrl}/v2/send/text", [
            'instance_id' => $instance,
            'access_token' => $token,
            'chatId' => "{$message->to}@c.us",
            'message' => $message->body,
            'message_type' => 'transactional',
        ]);

        if ($response->status() === 429) {
            throw new RateLimited(self::retryAfter($response), self::error($response));
        }
        if ($response->failed()) {
            throw new RuntimeException(self::error($response));
        }

        // The docs show an object ({id, _serialized}); the live API answers with the serialized string.
        $id = $response->json('id');

        return is_array($id) ? ($id['_serialized'] ?? $id['id'] ?? null) : (is_string($id) ? $id : null);
    }

    /**
     * The linked number's session status (WORKING, SCAN_QR_CODE, STOPPED, FAILED, BANNED…),
     * NOT_CONFIGURED without credentials, or null when Wawp can't be reached.
     */
    /**
     * Whether the center's number is still linked, for the screens: null when messages do not go
     * through Wawp, else sessionStatus() (UNREACHABLE when Wawp did not answer), cached 5 minutes.
     */
    public static function cachedStatus(): ?string
    {
        if (config('messaging.channel') !== 'wawp') {
            return null;
        }

        return Cache::remember('system:wawp-session', now()->addMinutes(5), fn () => self::sessionStatus() ?? 'UNREACHABLE');
    }

    public static function sessionStatus(): ?string
    {
        if (! config('messaging.wawp.instance_id') || ! config('messaging.wawp.access_token')) {
            return 'NOT_CONFIGURED';
        }

        try {
            [$baseUrl, $instance, $token] = self::credentials();
            $response = Http::timeout(10)->acceptJson()
                ->post("{$baseUrl}/v2/session/info?".http_build_query(['instance_id' => $instance, 'access_token' => $token]));
        } catch (Throwable) {
            return null;
        }

        return $response->successful() ? ($response->json('status') ?? null) : ($response->json('code') ?? null);
    }

    /** @return array{0: string, 1: string, 2: string} */
    private static function credentials(): array
    {
        $config = config('messaging.wawp');
        if (! $config['instance_id'] || ! $config['access_token']) {
            throw new RuntimeException('Wawp: WAWP_INSTANCE_ID and WAWP_ACCESS_TOKEN are not set.');
        }

        return [rtrim($config['base_url'], '/'), $config['instance_id'], $config['access_token']];
    }

    private static function retryAfter(Response $response): int
    {
        // The number's protection (the warm-up daily cap, or waiting for its first incoming chats)
        // lasts hours, not seconds: check again every half hour instead of every minute.
        if ($response->json('block_category') === 'number_warmup_limit' || $response->json('status') === 'daily_cap_reached') {
            return 1800;
        }

        $seconds = (int) ($response->json('retryAfter') ?? $response->json('details.retryAfter') ?? $response->header('Retry-After') ?: 60);

        return max(10, min($seconds, 3600));
    }

    private static function error(Response $response): string
    {
        $code = $response->json('code') ?? $response->status();
        $text = $response->json('message');

        return trim("Wawp: {$code} ".(is_string($text) ? $text : ''));
    }
}
