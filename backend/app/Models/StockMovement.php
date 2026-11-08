<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Immutable ledger row (ADR 0006). Never updated or deleted; corrections are new adjustments. */
class StockMovement extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['item_id', 'store_id', 'batch_id', 'qty', 'type', 'group', 'treatment_item_id', 'notes', 'created_by'];

    protected function casts(): array
    {
        return ['qty' => 'integer'];
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'item_id');
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(StockBatch::class, 'batch_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
