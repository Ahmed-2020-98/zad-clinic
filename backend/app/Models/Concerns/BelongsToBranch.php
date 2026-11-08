<?php

namespace App\Models\Concerns;

use App\Models\Branch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Operational records that live in one branch (ADR 0007).
 */
trait BelongsToBranch
{
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function scopeInBranch(Builder $query, int $branchId): Builder
    {
        return $query->where($this->getTable().'.branch_id', $branchId);
    }
}
