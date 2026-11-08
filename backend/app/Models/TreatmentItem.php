<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** One diagnosed procedure in a patient's numbered treatment plan (M-04). */
class TreatmentItem extends Model
{
    use BelongsToBranch, LogsActivity;

    /** FDI numbers: permanent 11–18, 21–28, 31–38, 41–48; primary 51–55, 61–65, 71–75, 81–85. */
    public static function isValidTooth(int $n): bool
    {
        $quadrant = intdiv($n, 10);
        $tooth = $n % 10;

        return ($quadrant >= 1 && $quadrant <= 4 && $tooth >= 1 && $tooth <= 8)
            || ($quadrant >= 5 && $quadrant <= 8 && $tooth >= 1 && $tooth <= 5);
    }

    protected $fillable = [
        'patient_id', 'branch_id', 'procedure_id', 'tooth', 'surfaces', 'arch', 'status', 'position', 'price', 'notes',
        'diagnosed_by', 'diagnosed_at', 'performed_by', 'performed_at', 'visit_id',
        'payment_exception_by', 'payment_exception_at', 'payment_exception_reason',
    ];

    protected $attributes = ['status' => 'diagnosed'];

    protected function casts(): array
    {
        return [
            'tooth' => 'integer',
            'price' => 'integer',
            'position' => 'integer',
            'diagnosed_at' => 'datetime',
            'performed_at' => 'datetime',
            'payment_exception_at' => 'datetime',
        ];
    }

    public function isOpen(): bool
    {
        return in_array($this->status, ['diagnosed', 'planned'], true);
    }

    public function procedure(): BelongsTo
    {
        return $this->belongsTo(Procedure::class);
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function diagnosedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'diagnosed_by');
    }

    public function performedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'performed_by');
    }

    public function exceptionBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'payment_exception_by');
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('treatment')
            ->logOnly(['status', 'price', 'tooth', 'surfaces', 'performed_by', 'payment_exception_reason', 'position'])
            ->logOnlyDirty();
    }
}
