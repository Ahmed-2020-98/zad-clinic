<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Lead;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** M-15 (first slice): leads, fed by the public website booking form. */
class LeadController extends Controller
{
    public function index(Request $request)
    {
        $branchId = $request->attributes->get('branch_id');

        return Lead::query()
            ->where(fn ($q) => $q->where('branch_id', $branchId)->orWhereNull('branch_id'))
            ->when($request->query('status'), fn ($q, $v) => $q->where('status', $v))
            ->with('branch:id,name_ar,name_en')
            ->latest('id')
            ->paginate(30);
    }

    public function update(Request $request, Lead $lead): Lead
    {
        $lead->update($request->validate(['status' => ['required', Rule::in(['new', 'contacted', 'booked', 'lost'])]]));

        return $lead;
    }

    /** Public, unauthenticated, rate-limited. */
    public function publicStore(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['required', 'string', 'regex:/^\+?[0-9]{8,15}$/'],
            'branch_code' => ['nullable', 'string', 'exists:branches,code'],
            'service' => ['nullable', 'string', 'max:120'],
            'preferred_date' => ['nullable', 'date', 'after_or_equal:today'],
            'message' => ['nullable', 'string', 'max:1000'],
            'website' => ['prohibited'], // honeypot
        ]);

        Lead::create([
            'branch_id' => isset($data['branch_code']) ? Branch::where('code', $data['branch_code'])->value('id') : null,
            'name' => $data['name'],
            'phone' => $data['phone'],
            'service' => $data['service'] ?? null,
            'preferred_date' => $data['preferred_date'] ?? null,
            'message' => $data['message'] ?? null,
            'source' => 'website',
        ]);

        return response()->json(['ok' => true], 201);
    }
}
