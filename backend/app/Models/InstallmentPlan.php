<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** A schedule of dues for a patient's balance (M-08). */
class InstallmentPlan extends Model
{
    use BelongsToBranch, LogsActivity;

    protected $fillable = ['patient_id', 'branch_id', 'total', 'status', 'notes', 'created_by'];

    protected $attributes = ['status' => 'active'];

    protected function casts(): array
    {
        return ['total' => 'integer'];
    }

    public function installments(): HasMany
    {
        return $this->hasMany(Installment::class)->orderBy('number');
    }

    public function items(): BelongsToMany
    {
        return $this->belongsToMany(TreatmentItem::class, 'installment_plan_items');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('installments')->logOnly(['total', 'status'])->logOnlyDirty();
    }
}
