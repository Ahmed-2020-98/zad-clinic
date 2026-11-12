<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** P9: staff report a problem from any screen; the owner and admin answer and close it. */
class SupportController extends Controller
{
    public function index(Request $request): array
    {
        $data = $request->validate(['status' => ['nullable', Rule::in(SupportTicket::STATUSES)]]);
        $manager = $request->user()->can('support.manage');
        $scope = SupportTicket::query()->when(! $manager, fn ($q) => $q->where('user_id', $request->user()->id));

        return [
            'data' => (clone $scope)
                ->with(['user:id,name', 'branch:id,code,name_ar,name_en', 'replier:id,name'])
                ->when($data['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
                ->orderByRaw("CASE status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END")
                ->latest()->limit(200)->get(),
            'counts' => (clone $scope)->selectRaw('status, COUNT(*) as n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n),
        ];
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(SupportTicket::KINDS)],
            'message' => ['required', 'string', 'min:5', 'max:5000'],
            'page' => ['nullable', 'string', 'max:255'],
            'meta' => ['nullable', 'array'],
            'meta.*' => ['nullable', 'string', 'max:500'],
        ]);
        $ticket = SupportTicket::create($data + ['user_id' => $request->user()->id, 'branch_id' => $request->attributes->get('branch_id')]);

        return response()->json($ticket->load(['user:id,name', 'branch:id,code,name_ar,name_en']), 201);
    }

    public function update(Request $request, SupportTicket $ticket): SupportTicket
    {
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(SupportTicket::STATUSES)],
            'reply' => ['sometimes', 'nullable', 'string', 'max:5000'],
        ]);
        if (array_key_exists('reply', $data)) {
            $data['replied_by'] = $request->user()->id;
        }
        if (isset($data['status'])) {
            $data['resolved_at'] = $data['status'] === 'done' ? ($ticket->resolved_at ?? now()) : null;
        }
        $ticket->update($data);

        return $ticket->load(['user:id,name', 'branch:id,code,name_ar,name_en', 'replier:id,name']);
    }
}
