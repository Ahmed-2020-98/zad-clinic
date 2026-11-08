<?php

namespace App\Models;

use App\Casts\DateOnly;
use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** Branch expense (M-11). Never edited or deleted: mistakes are voided with a reason. */
class Expense extends Model
{
    use BelongsToBranch, LogsActivity;

    public const CATEGORIES = ['rent', 'utilities', 'suppliers', 'marketing', 'salaries', 'maintenance', 'payables', 'other'];

    protected $fillable = ['branch_id', 'category', 'amount', 'spent_on', 'payee', 'method', 'reference', 'notes', 'created_by', 'voided_at', 'voided_by', 'void_reason'];

    protected function casts(): array
    {
        return ['amount' => 'integer', 'spent_on' => DateOnly::class, 'voided_at' => 'datetime'];
    }

    public function scopeValid(Builder $query): Builder
    {
        return $query->whereNull('voided_at');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function voider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'voided_by');
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('expenses')->logOnly(['category', 'amount', 'spent_on', 'voided_at', 'void_reason'])->logOnlyDirty();
    }
}
