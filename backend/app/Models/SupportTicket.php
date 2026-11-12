<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** P9: a problem, request or question sent by a staff member from any screen. */
class SupportTicket extends Model
{
    public const KINDS = ['problem', 'request', 'question'];

    public const STATUSES = ['open', 'in_progress', 'done'];

    protected $fillable = ['user_id', 'branch_id', 'kind', 'page', 'message', 'status', 'reply', 'replied_by', 'resolved_at', 'meta'];

    protected function casts(): array
    {
        return ['meta' => 'array', 'resolved_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function replier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'replied_by');
    }
}
