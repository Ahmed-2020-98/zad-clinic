<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/** One patient message: the outbox row and its delivery log (M-13). */
class Message extends Model
{
    public const STATUSES = ['scheduled', 'sent', 'failed', 'cancelled', 'skipped'];

    public const MAX_ATTEMPTS = 3;

    protected $fillable = [
        'patient_id', 'branch_id', 'kind', 'to', 'body', 'vars', 'status', 'send_at', 'sent_at',
        'channel', 'provider_id', 'attempts', 'error', 'subject_type', 'subject_id', 'dedupe_key', 'created_by',
    ];

    protected $attributes = ['status' => 'scheduled', 'attempts' => 0];

    protected function casts(): array
    {
        return ['vars' => 'array', 'send_at' => 'datetime', 'sent_at' => 'datetime', 'attempts' => 'integer'];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function subject(): MorphTo
    {
        return $this->morphTo();
    }
}
