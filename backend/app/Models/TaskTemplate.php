<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A recurring task (M-14): every day, on a weekday, or on a day of the month. */
class TaskTemplate extends Model
{
    use BelongsToBranch;

    public const RECURRENCES = ['daily', 'weekly', 'monthly'];

    protected $fillable = ['branch_id', 'title', 'description', 'assignee_id', 'recurrence', 'weekday', 'month_day', 'priority', 'is_active', 'created_by'];

    protected function casts(): array
    {
        return ['weekday' => 'integer', 'month_day' => 'integer', 'is_active' => 'boolean'];
    }

    public function isDueOn(CarbonInterface $day): bool
    {
        return match ($this->recurrence) {
            'daily' => true,
            'weekly' => $day->dayOfWeek === $this->weekday,
            'monthly' => $day->day === $this->month_day,
        };
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assignee_id');
    }
}
