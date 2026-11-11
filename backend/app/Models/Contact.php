<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Phone directory entry (M-15): suppliers, technicians, maintenance… shared by both branches. */
class Contact extends Model
{
    public const KINDS = ['supplier', 'technician', 'maintenance', 'lab', 'other'];

    protected $fillable = ['kind', 'name', 'company', 'phone', 'phone_alt', 'email', 'specialty', 'notes', 'is_active', 'created_by'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }
}
