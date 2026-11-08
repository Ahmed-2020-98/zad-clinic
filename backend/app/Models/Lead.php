<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Lead extends Model
{
    protected $fillable = ['branch_id', 'name', 'phone', 'source', 'service', 'preferred_date', 'message', 'status'];

    protected function casts(): array
    {
        return ['preferred_date' => 'date'];
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
