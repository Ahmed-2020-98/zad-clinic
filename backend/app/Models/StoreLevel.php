<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StoreLevel extends Model
{
    public $timestamps = false;

    protected $fillable = ['store_id', 'item_id', 'min_qty', 'par_qty'];

    protected function casts(): array
    {
        return ['min_qty' => 'integer', 'par_qty' => 'integer'];
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'item_id');
    }
}
