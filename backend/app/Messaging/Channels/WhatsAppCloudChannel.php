<?php

namespace App\Messaging\Channels;

use App\Models\Message;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Official WhatsApp Cloud API. Sends the Meta-approved template mapped to the message kind. */
class WhatsAppCloudChannel implements Channel
{
    public function name(): string
    {
        return 'whatsapp';
    }

    public function send(Message $message): ?string
    {
        $config = config('messaging.whatsapp');
        $kindKey = str_replace('.', '_', $message->kind);
        $template = $config['templates'][$message->kind] ?? $config['templates'][$kindKey] ?? null;
        if (! $template || ! $config['token'] || ! $config['phone_number_id']) {
            throw new RuntimeException("No approved WhatsApp template for {$message->kind}.");
        }

        $parameters = array_map(
            fn (string $var) => ['type' => 'text', 'text' => (string) (($message->vars ?? [])[$var] ?? '-')],
            $template['params'] ?? [],
        );

        $response = Http::withToken($config['token'])
            ->timeout(15)
            ->post("https://graph.facebook.com/{$config['api_version']}/{$config['phone_number_id']}/messages", [
                'messaging_product' => 'whatsapp',
                'to' => $message->to,
                'type' => 'template',
                'template' => [
                    'name' => $template['name'],
                    'language' => ['code' => $config['language']],
                    'components' => $parameters ? [['type' => 'body', 'parameters' => $parameters]] : [],
                ],
            ]);

        if ($response->failed()) {
            throw new RuntimeException('WhatsApp: '.($response->json('error.message') ?? $response->status()));
        }

        return $response->json('messages.0.id');
    }
}
