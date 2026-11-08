<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A stocked material (M-12). Quantities everywhere are integers in ten-thousandths of `unit`. */
class InventoryItem extends Model
{
    public const SCALE = 10000;

    protected $fillable = ['name', 'unit', 'category', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }
}
