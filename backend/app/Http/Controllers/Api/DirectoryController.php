<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\User;
use Illuminate\Http\Request;

/** Lookups for forms: doctors and public branch info. */
class DirectoryController extends Controller
{
    /** Doctors who work in the current branch. */
    public function doctors(Request $request)
    {
        return User::role('doctor')
            ->where('is_active', true)
            ->whereHas('branches', fn ($q) => $q->whereKey($request->attributes->get('branch_id')))
            ->orderBy('name')
            ->get(['id', 'name']);
    }

    public function publicBranches()
    {
        return Branch::query()->where('is_active', true)->orderBy('id')
            ->get(['code', 'name_ar', 'name_en', 'address', 'phone', 'maps_url']);
    }
}
