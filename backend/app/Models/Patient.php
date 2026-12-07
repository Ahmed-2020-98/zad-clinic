<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

class Patient extends Model
{
    use HasFactory, LogsActivity;

    protected $fillable = [
        'full_name', 'birth_year', 'gender', 'phone', 'phone_alt', 'referral_source',
        'chronic_diseases', 'allergies', 'medical_notes', 'notes', 'messages_opt_out', 'created_by',
        // Visitor intake sheet.
        'occupation', 'address', 'has_allergies', 'takes_medications', 'current_medications', 'had_surgery',
        'had_complications', 'has_regular_doctor', 'regular_doctor_name', 'regular_doctor_phone',
        'visited_dentist_before', 'pregnant_or_nursing',
    ];

    public const INTAKE_FLAGS = [
        'has_allergies', 'takes_medications', 'had_surgery', 'had_complications',
        'has_regular_doctor', 'visited_dentist_before', 'pregnant_or_nursing',
    ];

    protected $appends = ['age'];

    protected function casts(): array
    {
        return [
            'birth_year' => 'integer',
            'chronic_diseases' => 'array',
            'allergies' => 'array',
            'messages_opt_out' => 'boolean',
            ...array_fill_keys(self::INTAKE_FLAGS, 'boolean'),
        ];
    }

    /** File number derived from the id, so two receptionists can never get the same one. */
    protected static function booted(): void
    {
        static::created(function (Patient $patient) {
            $patient->file_number = 'Z'.str_pad((string) $patient->id, 6, '0', STR_PAD_LEFT);
            $patient->saveQuietly();
        });
    }

    public function getAgeAttribute(): ?int
    {
        return $this->birth_year ? (int) now()->year - $this->birth_year : null;
    }

    public function scopeSearch(Builder $query, ?string $term): Builder
    {
        $term = trim((string) $term);
        if ($term === '') {
            return $query;
        }

        return $query->where(function (Builder $q) use ($term) {
            $q->where('full_name', 'like', "%{$term}%")
                ->orWhere('phone', 'like', "{$term}%")
                ->orWhere('phone_alt', 'like', "{$term}%")
                ->orWhere('file_number', $term)
                // Dentalore file numbers still work after the migration (M-17).
                ->orWhere('legacy_file_number', $term);
        });
    }

    public function visits(): HasMany
    {
        return $this->hasMany(Visit::class);
    }

    public function appointments(): HasMany
    {
        return $this->hasMany(Appointment::class);
    }

    public function files(): HasMany
    {
        return $this->hasMany(MedicalFile::class);
    }

    public function prescriptions(): HasMany
    {
        return $this->hasMany(Prescription::class);
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->logFillable()->logOnlyDirty();
    }
}
