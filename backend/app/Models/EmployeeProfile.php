<?php

namespace App\Models;

use App\Casts\DateOnly;
use Illuminate\Database\Eloquent\Model;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** The employee file (M-14), one per user. */
class EmployeeProfile extends Model
{
    use LogsActivity;

    protected $fillable = ['user_id', 'job_title', 'national_id', 'birth_date', 'hired_on', 'address', 'emergency_contact', 'notes'];

    protected function casts(): array
    {
        return ['birth_date' => DateOnly::class, 'hired_on' => DateOnly::class];
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('hr')->logFillable()->logOnlyDirty();
    }
}
