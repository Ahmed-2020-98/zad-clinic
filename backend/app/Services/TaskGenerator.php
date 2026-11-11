<?php

namespace App\Services;

use App\Models\Task;
use App\Models\TaskTemplate;
use Carbon\CarbonInterface;
use Illuminate\Database\UniqueConstraintViolationException;

/**
 * Turns recurring tasks into the day's tasks. Safe to run any number of times for the same day
 * (unique template + day), so the daily scheduler and the first visit to the task list can both call it.
 */
class TaskGenerator
{
    public static function forDay(CarbonInterface $day, ?int $branchId = null): int
    {
        $made = 0;
        $templates = TaskTemplate::query()->where('is_active', true)
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->whereDoesntHave('tasks', fn ($q) => $q->whereDate('due_on', $day->toDateString()))
            ->get();

        foreach ($templates as $template) {
            if (! $template->isDueOn($day)) {
                continue;
            }
            try {
                Task::create([
                    'branch_id' => $template->branch_id,
                    'task_template_id' => $template->id,
                    'title' => $template->title,
                    'description' => $template->description,
                    'assignee_id' => $template->assignee_id,
                    'due_on' => $day->toDateString(),
                    'priority' => $template->priority,
                    'created_by' => $template->created_by,
                ]);
                $made++;
            } catch (UniqueConstraintViolationException) {
                // Another request made it a moment ago.
            }
        }

        return $made;
    }
}
