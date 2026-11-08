<?php

namespace App\Models;

use App\Casts\DateOnly;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/**
 * How a doctor is paid, from a date onwards (M-09). Schemes from the proposal:
 * percentage of the net after lab, fixed salary + bonus above a target, fixed salary, or per piece.
 */
class DoctorCompensation extends Model
{
    use LogsActivity;

    public const SCHEMES = ['percentage', 'salary_target', 'salary', 'per_piece'];

    // Laravel treats "compensation" as uncountable, so name the table explicitly.
    protected $table = 'doctor_compensations';

    protected $fillable = ['user_id', 'scheme', 'percentage', 'salary', 'target', 'bonus_percentage', 'effective_from', 'notes', 'created_by'];

    protected function casts(): array
    {
        return ['percentage' => 'integer', 'salary' => 'integer', 'target' => 'integer', 'bonus_percentage' => 'integer', 'effective_from' => DateOnly::class];
    }

    public function rates(): HasMany
    {
        return $this->hasMany(DoctorPieceRate::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('earnings')->logFillable()->logOnlyDirty();
    }
}
