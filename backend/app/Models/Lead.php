<?php

namespace App\Models;

use App\Casts\DateOnly;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A possible patient (M-15): from the website form or added by reception. */
class Lead extends Model
{
    public const STATUSES = ['new', 'contacted', 'booked', 'lost'];

    /** Where the person came from; mirrors the patient referral sources plus the website form. */
    public const SOURCES = ['website', 'phone', 'whatsapp', 'facebook', 'instagram', 'tiktok', 'google', 'friend', 'walk_in', 'other'];

    protected $fillable = [
        'branch_id', 'name', 'phone', 'source', 'service', 'preferred_date', 'message', 'status',
        'patient_id', 'lost_reason', 'notes', 'created_by', 'contacted_at', 'converted_at',
    ];

    protected function casts(): array
    {
        return ['preferred_date' => DateOnly::class, 'contacted_at' => 'datetime', 'converted_at' => 'datetime'];
    }

    /** Leads a branch works on: its own, plus website requests that named no branch. */
    #[Scope]
    protected function inBranch(Builder $query, int $branchId): void
    {
        $query->where(fn ($q) => $q->where('branch_id', $branchId)->orWhereNull('branch_id'));
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
