<?php

namespace App\Models;

use App\Casts\DateOnly;
use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** Work sent to a lab, tracked sent → received → delivered to the patient (M-10). */
class LabCase extends Model
{
    use BelongsToBranch, LogsActivity;

    public const TRANSITIONS = ['sent' => ['received', 'cancelled'], 'received' => ['delivered'], 'delivered' => [], 'cancelled' => []];

    protected $fillable = [
        'patient_id', 'branch_id', 'lab_id', 'treatment_item_id', 'doctor_id', 'description', 'shade', 'cost', 'status',
        'sent_on', 'due_on', 'received_on', 'delivered_on', 'notes', 'created_by',
    ];

    protected $attributes = ['status' => 'sent'];

    protected $appends = ['overdue'];

    protected function casts(): array
    {
        return ['cost' => 'integer', 'sent_on' => DateOnly::class, 'due_on' => DateOnly::class, 'received_on' => DateOnly::class, 'delivered_on' => DateOnly::class];
    }

    /** Still at the lab after its due date. */
    public function getOverdueAttribute(): bool
    {
        return $this->status === 'sent' && $this->due_on !== null && $this->due_on->lt(today());
    }

    public function lab(): BelongsTo
    {
        return $this->belongsTo(Lab::class);
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function treatmentItem(): BelongsTo
    {
        return $this->belongsTo(TreatmentItem::class);
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('labs')->logOnly(['status', 'cost', 'lab_id', 'due_on'])->logOnlyDirty();
    }
}
