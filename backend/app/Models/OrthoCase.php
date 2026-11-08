<?php

namespace App\Models;

use App\Casts\DateOnly;
use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** An orthodontic treatment (M-05). An active case with no contact for 30 days is a leakage risk (P6). */
class OrthoCase extends Model
{
    use BelongsToBranch, LogsActivity;

    public const APPLIANCES = ['fixed_metal', 'fixed_ceramic', 'clear_aligners', 'removable', 'other'];

    /** Wire sizes from the proposal: round .012–.018 and rectangular 16×22 up to 19×25. */
    public const WIRES = ['12', '14', '16', '18', '16x22', '17x25', '18x25', '19x25'];

    public const LEAKAGE_DAYS = 30;

    protected $fillable = ['patient_id', 'branch_id', 'doctor_id', 'appliance', 'status', 'started_on', 'ended_on', 'notes'];

    protected $attributes = ['status' => 'active'];

    protected function casts(): array
    {
        return ['started_on' => DateOnly::class, 'ended_on' => DateOnly::class];
    }

    public function records(): HasMany
    {
        return $this->hasMany(OrthoRecord::class)->orderByDesc('recorded_on')->orderByDesc('id');
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('ortho')->logFillable()->logOnlyDirty();
    }
}
