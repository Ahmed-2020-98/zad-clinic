<?php

namespace App\Messaging\Channels;

use App\Models\Message;

interface Channel
{
    public function name(): string;

    /**
     * Hand the message to the provider. Returns the provider's message id, if any.
     *
     * @throws \Throwable when the provider refuses it (the message is retried, then marked failed)
     */
    public function send(Message $message): ?string;
}
