<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A call attempt on a leakage alert. It never clears the alert by itself. */
class FollowUpCall extends Model
{
    public const KINDS = ['ortho', 'implant', 'installment'];

    public const OUTCOMES = ['no_answer', 'will_book', 'will_pay', 'declined', 'other'];

    protected $fillable = ['patient_id', 'branch_id', 'kind', 'outcome', 'note', 'created_by'];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
