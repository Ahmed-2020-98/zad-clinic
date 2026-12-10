<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/**
 * Patient account movement (M-07). Never edited: mistakes are voided with a reason.
 * Balance = charges − payments − discounts + refunds (positive = the patient owes).
 */
class LedgerEntry extends Model
{
    use BelongsToBranch, LogsActivity;

    public const METHODS = ['cash', 'card', 'instapay', 'wallet', 'transfer'];

    protected $fillable = ['patient_id', 'branch_id', 'type', 'amount', 'method', 'reference', 'notes', 'treatment_item_id', 'created_by', 'voided_at', 'voided_by', 'void_reason'];

    protected function casts(): array
    {
        return ['amount' => 'integer', 'voided_at' => 'datetime'];
    }

    public function scopeValid(Builder $query): Builder
    {
        return $query->whereNull('voided_at');
    }

    /**
     * Leaves out balances carried over from Dentalore («رصيد سابق»): they count in the patient's
     * account, but were neither earned nor collected here, so not in collections or the cash box.
     */
    public function scopeExceptCarriedBalances(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $q->whereNull('legacy_id')->orWhere('legacy_id', 'not like', 'balances:%'));
    }

    /** Effect on what the patient owes. */
    public function signedAmount(): int
    {
        return in_array($this->type, ['charge', 'refund'], true) ? $this->amount : -$this->amount;
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function voider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'voided_by');
    }

    public function treatmentItem(): BelongsTo
    {
        return $this->belongsTo(TreatmentItem::class);
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('billing')->logOnly(['type', 'amount', 'method', 'voided_at', 'void_reason'])->logOnlyDirty();
    }
}
