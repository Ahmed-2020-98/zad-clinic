<?php

namespace App\Console\Commands;

use App\Services\TaskGenerator;
use Illuminate\Console\Command;

/** Runs every night: makes the day's recurring tasks (M-14). */
class GenerateTasks extends Command
{
    protected $signature = 'tasks:generate';

    protected $description = "Create today's recurring tasks";

    public function handle(): int
    {
        $this->info(TaskGenerator::forDay(today()).' task(s) created.');

        return self::SUCCESS;
    }
}
