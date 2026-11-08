<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LabPrice extends Model
{
    public $timestamps = false;

    protected $fillable = ['lab_id', 'procedure_id', 'price'];

    protected function casts(): array
    {
        return ['price' => 'integer'];
    }

    public function procedure(): BelongsTo
    {
        return $this->belongsTo(Procedure::class);
    }
}
