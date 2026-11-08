<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** An edited copy of a built-in message text (App\Messaging\Templates). */
class MessageTemplate extends Model
{
    use LogsActivity;

    protected $fillable = ['key', 'body', 'is_active', 'updated_by'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('messages')->logOnly(['body', 'is_active'])->logOnlyDirty();
    }
}
