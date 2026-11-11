<?php

namespace App\Models;

use App\Casts\DateOnly;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** An employment contract. Salary in piasters. Never edited after the fact: a new one ends the old. */
class EmployeeContract extends Model
{
    use LogsActivity;

    public const TYPES = ['full_time', 'part_time', 'contractor', 'trainee'];

    protected $fillable = ['user_id', 'type', 'starts_on', 'ends_on', 'salary', 'working_hours', 'terms', 'document_path', 'document_name', 'created_by'];

    protected $hidden = ['document_path'];

    protected $appends = ['state', 'has_document'];

    protected function casts(): array
    {
        return ['starts_on' => DateOnly::class, 'ends_on' => DateOnly::class, 'salary' => 'integer'];
    }

    /** upcoming | active | ended, by today's date. */
    public function getStateAttribute(): string
    {
        if ($this->starts_on->isAfter(today())) {
            return 'upcoming';
        }

        return $this->ends_on && $this->ends_on->lt(today()) ? 'ended' : 'active';
    }

    public function getHasDocumentAttribute(): bool
    {
        return $this->document_path !== null;
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('hr')->logOnly(['type', 'starts_on', 'ends_on', 'salary'])->logOnlyDirty();
    }
}
