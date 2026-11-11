<?php

namespace App\Models;

use App\Casts\DateOnly;
use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A task for one person on one day (M-14). Spec: received → started → done. */
class Task extends Model
{
    use BelongsToBranch;

    /** Each step may also be skipped forward (done straight from assigned). */
    public const FLOW = ['assigned' => 0, 'received' => 1, 'started' => 2, 'done' => 3];

    protected $fillable = [
        'branch_id', 'task_template_id', 'title', 'description', 'assignee_id', 'due_on', 'priority',
        'status', 'received_at', 'started_at', 'done_at', 'note', 'created_by',
    ];

    protected $attributes = ['status' => 'assigned', 'priority' => 'normal'];

    protected $appends = ['overdue'];

    protected function casts(): array
    {
        return ['due_on' => DateOnly::class, 'received_at' => 'datetime', 'started_at' => 'datetime', 'done_at' => 'datetime'];
    }

    public function getOverdueAttribute(): bool
    {
        return ! in_array($this->status, ['done', 'cancelled'], true) && $this->due_on->lt(today());
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assignee_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
