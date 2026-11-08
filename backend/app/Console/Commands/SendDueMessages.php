<?php

namespace App\Console\Commands;

use App\Messaging\Notifier;
use Illuminate\Console\Command;

/** Runs every minute from the scheduler (cron on Hostinger): sends reminders that fell due. */
class SendDueMessages extends Command
{
    protected $signature = 'messages:send';

    protected $description = 'Send patient messages whose time has come';

    public function handle(Notifier $notifier): int
    {
        $sent = $notifier->sendDue();
        if ($sent) {
            $this->info("Processed {$sent} message(s).");
        }

        return self::SUCCESS;
    }
}
