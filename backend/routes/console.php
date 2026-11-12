<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// P6: reminders and other scheduled patient messages. Production cron: `* * * * * php artisan schedule:run`.
Schedule::command('messages:send')->everyMinute()->withoutOverlapping();

// P7: the day's recurring tasks, made just after midnight (clinic time).
Schedule::command('tasks:generate')->dailyAt('00:05');

// P8: nightly database backup, kept 30 days (spec).
Schedule::command('backup:database')->dailyAt('03:00');
