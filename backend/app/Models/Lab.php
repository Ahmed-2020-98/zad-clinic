<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** External dental lab with its own price list (M-10). */
class Lab extends Model
{
    protected $fillable = ['name', 'phone', 'contact_person', 'notes', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public function prices(): HasMany
    {
        return $this->hasMany(LabPrice::class);
    }
}
