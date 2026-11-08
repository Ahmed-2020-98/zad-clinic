<?php

namespace App\Models;

use App\Casts\DateOnly;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One stage / adjustment of an orthodontic case for one arch. */
class OrthoRecord extends Model
{
    protected $fillable = ['ortho_case_id', 'visit_id', 'arch', 'stage', 'wire_size', 'wire_material', 'notes', 'recorded_by', 'recorded_on'];

    protected function casts(): array
    {
        return ['stage' => 'integer', 'recorded_on' => DateOnly::class];
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
