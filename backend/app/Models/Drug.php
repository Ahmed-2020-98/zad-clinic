<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Drug extends Model
{
    use HasFactory;

    protected $fillable = ['name', 'form', 'default_dose', 'default_frequency', 'default_duration', 'default_instructions', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }
}
