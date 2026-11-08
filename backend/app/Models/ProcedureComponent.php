<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Material used by one procedure, e.g. root canal uses 0.25 syringe (qty 2500). */
class ProcedureComponent extends Model
{
    public $timestamps = false;

    protected $fillable = ['procedure_id', 'item_id', 'qty'];

    protected function casts(): array
    {
        return ['qty' => 'integer'];
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'item_id');
    }
}
