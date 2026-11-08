<?php

namespace App\Models;

use App\Casts\DateOnly;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Installment extends Model
{
    protected $fillable = ['installment_plan_id', 'number', 'due_on', 'amount', 'ledger_entry_id', 'paid_at'];

    protected $appends = ['overdue'];

    protected function casts(): array
    {
        return ['number' => 'integer', 'amount' => 'integer', 'due_on' => DateOnly::class, 'paid_at' => 'datetime'];
    }

    public function getOverdueAttribute(): bool
    {
        return $this->paid_at === null && $this->due_on->lt(today());
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(InstallmentPlan::class, 'installment_plan_id');
    }
}
