<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** Money actually paid to a doctor against a month's earnings. */
class DoctorPayout extends Model
{
    use LogsActivity;

    protected $fillable = ['user_id', 'month', 'amount', 'method', 'notes', 'created_by'];

    protected function casts(): array
    {
        return ['amount' => 'integer'];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('earnings')->logFillable()->logOnlyDirty();
    }
}
