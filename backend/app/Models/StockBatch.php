<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** One purchase lot of an item; keeps its unit cost so stock value is exact (Zakat). */
class StockBatch extends Model
{
    protected $fillable = ['item_id', 'unit_cost', 'received_on', 'purchase_order_id', 'expires_on'];

    protected function casts(): array
    {
        return ['unit_cost' => 'integer', 'received_on' => 'date', 'expires_on' => 'date'];
    }
}
