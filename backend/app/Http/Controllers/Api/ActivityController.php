<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Spatie\Activitylog\Models\Activity;

/** Read-only audit trail for owner and admin (M-18). */
class ActivityController extends Controller
{
    public function index(Request $request)
    {
        $request->validate([
            'log' => ['nullable', 'string', 'max:50'],
            'causer_id' => ['nullable', 'integer'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ]);

        $page = Activity::query()
            ->when($request->query('log'), fn ($q, $v) => $q->where('log_name', $v))
            ->when($request->query('causer_id'), fn ($q, $v) => $q->where('causer_type', (new User)->getMorphClass())->where('causer_id', $v))
            ->when($request->query('from'), fn ($q, $v) => $q->whereDate('created_at', '>=', $v))
            ->when($request->query('to'), fn ($q, $v) => $q->whereDate('created_at', '<=', $v))
            ->with('causer:id,name')
            ->latest('id')
            ->paginate(50);

        $page->getCollection()->transform(fn (Activity $a) => [
            'id' => $a->id,
            'log' => $a->log_name,
            'event' => $a->event ?? $a->description,
            'subject_type' => $a->subject_type ? class_basename($a->subject_type) : null,
            'subject_id' => $a->subject_id,
            'causer' => $a->causer?->only(['id', 'name']),
            'changes' => $a->attribute_changes,
            'properties' => $a->properties,
            'created_at' => $a->created_at,
        ]);

        return $page;
    }

    public function logs(): array
    {
        return Activity::query()->distinct()->orderBy('log_name')->pluck('log_name')->all();
    }
}
