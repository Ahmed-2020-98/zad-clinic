<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

class Visit extends Model
{
    use BelongsToBranch, HasFactory, LogsActivity;

    /** Allowed transitions of the visit cycle (spec: critical path 1). */
    public const TRANSITIONS = [
        'arrived' => ['in_progress'],
        'in_progress' => ['checked_out'],
        'checked_out' => ['completed', 'needs_follow_up'],
        'completed' => [],
        'needs_follow_up' => [],
    ];

    protected $fillable = [
        'branch_id', 'clinic_id', 'doctor_id', 'patient_id', 'appointment_id', 'status',
        'arrived_at', 'started_at', 'checked_out_at', 'closed_at', 'notes',
    ];

    protected $attributes = ['status' => 'arrived'];

    protected $appends = ['wait_seconds'];

    protected function casts(): array
    {
        return [
            'arrived_at' => 'datetime',
            'started_at' => 'datetime',
            'checked_out_at' => 'datetime',
            'closed_at' => 'datetime',
        ];
    }

    /** Time from arrival until the doctor started; live while still waiting. */
    public function getWaitSecondsAttribute(): ?int
    {
        if (! $this->arrived_at) {
            return null;
        }
        $end = $this->started_at ?? now();

        return max(0, (int) $this->arrived_at->diffInSeconds($end));
    }

    public function canMoveTo(string $status): bool
    {
        return in_array($status, self::TRANSITIONS[$this->status] ?? [], true);
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function clinic(): BelongsTo
    {
        return $this->belongsTo(Clinic::class);
    }

    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->logOnly(['status', 'started_at', 'checked_out_at', 'closed_at'])->logOnlyDirty();
    }
}
