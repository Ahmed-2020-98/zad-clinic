<?php

namespace App\Jobs;

use App\Messaging\Notifier;
use App\Models\Message;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Sends a message that is due now (a booking confirmation, say) without waiting for the scheduler. */
class DeliverMessage implements ShouldQueue
{
    use Queueable;

    public function __construct(public int $messageId) {}

    public function handle(Notifier $notifier): void
    {
        if ($message = Message::find($this->messageId)) {
            $notifier->deliver($message);
        }
    }
}
