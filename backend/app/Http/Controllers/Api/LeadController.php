<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Lead;
use App\Models\Patient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

/** M-15: leads from the website form and from reception, through to a patient and a booking. */
class LeadController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'status' => ['nullable', Rule::in(Lead::STATUSES)],
            'source' => ['nullable', Rule::in(Lead::SOURCES)],
            'q' => ['nullable', 'string', 'max:100'],
        ]);
        $branchId = $request->attributes->get('branch_id');

        $query = Lead::query()->where(fn ($q) => $q->where('branch_id', $branchId)->orWhereNull('branch_id'));
        $counts = (clone $query)->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');

        $page = $query
            ->when($data['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($data['source'] ?? null, fn ($q, $v) => $q->where('source', $v))
            ->when($data['q'] ?? null, fn ($q, $v) => $q->where(fn ($w) => $w->where('name', 'like', "%{$v}%")->orWhere('phone', 'like', "{$v}%")))
            ->with(['branch:id,name_ar,name_en', 'patient:id,file_number,full_name,phone', 'creator:id,name'])
            // New requests first: they are the ones waiting for a call.
            ->orderByRaw("case when status = 'new' then 0 when status = 'contacted' then 1 else 2 end")
            ->latest('id')
            ->paginate(30);

        return ['data' => $page->items(), 'meta' => ['total' => $page->total(), 'last_page' => $page->lastPage()], 'counts' => $counts];
    }

    /** Reception adds a lead from a call, a message or a walk-in. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['required', 'string', 'regex:/^\+?[0-9]{8,15}$/'],
            'source' => ['required', Rule::in(Lead::SOURCES)],
            'service' => ['nullable', 'string', 'max:120'],
            'preferred_date' => ['nullable', 'date', 'after_or_equal:today'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $lead = Lead::create($data + ['branch_id' => $request->attributes->get('branch_id'), 'created_by' => $request->user()->id]);

        return response()->json($lead->load('creator:id,name'), 201);
    }

    public function update(Request $request, Lead $lead): Lead
    {
        $this->ensureVisible($request, $lead);
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(Lead::STATUSES)],
            'lost_reason' => ['nullable', 'required_if:status,lost', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        if (($data['status'] ?? null) === 'contacted' && ! $lead->contacted_at) {
            $data['contacted_at'] = now();
        }
        if (isset($data['status']) && $data['status'] !== 'lost') {
            $data['lost_reason'] = null;
        }
        // A website request is claimed by the branch that handles it.
        $lead->update($data + ['branch_id' => $lead->branch_id ?? $request->attributes->get('branch_id')]);

        return $lead->load(['patient:id,file_number,full_name,phone', 'creator:id,name']);
    }

    /**
     * One click from lead to patient: links the patient with the same mobile, or opens a new file.
     * The dashboard then opens the booking dialog; booking marks the lead as booked.
     */
    public function convert(Request $request, Lead $lead): JsonResponse
    {
        $this->ensureVisible($request, $lead);
        $data = $request->validate([
            'full_name' => ['required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'regex:/^\+?[0-9]{8,15}$/'],
        ]);
        $phone = $data['phone'] ?? $lead->phone;

        $patient = $lead->patient ?? Patient::where('phone', $phone)->orWhere('phone_alt', $phone)->first();
        $existing = (bool) $patient;
        if (! $patient) {
            $patient = Patient::create([
                'full_name' => $data['full_name'],
                'phone' => $phone,
                'referral_source' => in_array($lead->source, PatientController::REFERRAL_SOURCES, true) ? $lead->source : 'other',
                'notes' => trim(implode("\n", array_filter([$lead->service, $lead->message, $lead->notes]))) ?: null,
                'created_by' => $request->user()->id,
            ]);
            $this->patientMessages($request)->patientRegistered($patient->refresh(), $request->attributes->get('branch_id'));
        }

        $lead->update([
            'patient_id' => $patient->id,
            'converted_at' => $lead->converted_at ?? now(),
            'status' => $lead->status === 'new' ? 'contacted' : $lead->status,
            'contacted_at' => $lead->contacted_at ?? now(),
            'branch_id' => $lead->branch_id ?? $request->attributes->get('branch_id'),
        ]);

        return response()->json(['patient' => $patient->only(['id', 'file_number', 'full_name', 'phone']), 'existing' => $existing, 'lead' => $lead->fresh()], $existing ? 200 : 201);
    }

    /** Which source brings bookings: leads by source and outcome, and new patients by referral. */
    public function report(Request $request): array
    {
        $data = $request->validate(['from' => ['required', 'date'], 'to' => ['required', 'date', 'after_or_equal:from']]);
        $range = [Carbon::parse($data['from'])->startOfDay(), Carbon::parse($data['to'])->endOfDay()];
        $branchId = $request->attributes->get('branch_id');

        $leads = Lead::query()->where(fn ($q) => $q->where('branch_id', $branchId)->orWhereNull('branch_id'))
            ->whereBetween('created_at', $range)
            ->selectRaw('source, status, count(*) as n')->groupBy('source', 'status')->get();

        $sources = $leads->groupBy('source')->map(function ($rows, $source) {
            $by = $rows->pluck('n', 'status')->map(fn ($n) => (int) $n);
            $total = $by->sum();

            return [
                'source' => $source,
                'total' => $total,
                'new' => $by['new'] ?? 0,
                'contacted' => $by['contacted'] ?? 0,
                'booked' => $by['booked'] ?? 0,
                'lost' => $by['lost'] ?? 0,
                'conversion' => $total ? intdiv(($by['booked'] ?? 0) * 10000, $total) : 0,
            ];
        })->sortByDesc('booked')->values();

        $patients = Patient::whereBetween('created_at', $range)
            ->selectRaw("coalesce(referral_source, 'unknown') as source, count(*) as n")->groupBy('source')
            ->orderByDesc('n')->get()->map(fn ($r) => ['source' => $r->source, 'count' => (int) $r->n]);

        return ['leads' => $sources, 'patients' => $patients, 'totals' => [
            'leads' => $sources->sum('total'),
            'booked' => $sources->sum('booked'),
            'patients' => $patients->sum('count'),
        ]];
    }

    private function ensureVisible(Request $request, Lead $lead): void
    {
        abort_unless($lead->branch_id === null || (int) $lead->branch_id === $request->attributes->get('branch_id'), 404);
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
