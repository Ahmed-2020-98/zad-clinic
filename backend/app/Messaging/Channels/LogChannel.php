<?php

namespace App\Messaging\Channels;

use App\Models\Message;
use Illuminate\Support\Facades\Log;

/** Stand-in until the WhatsApp provider is chosen: the message is only written to the log. */
class LogChannel implements Channel
{
    public function name(): string
    {
        return 'log';
    }

    public function send(Message $message): ?string
    {
        Log::info("[message:{$message->kind}] to {$message->to}: {$message->body}");

        return null;
    }
}
