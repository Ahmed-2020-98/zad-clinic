<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Patient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** M-01: one global patient file shared by both branches (ADR 0007). */
class PatientController extends Controller
{
    public const REFERRAL_SOURCES = ['facebook', 'instagram', 'tiktok', 'google', 'friend', 'doctor', 'walk_in', 'other'];

    public function index(Request $request)
    {
        return Patient::query()
            ->search($request->query('q'))
            ->latest('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));
    }

    /**
     * A phone number already on file usually means the patient exists (e.g. booked by a relative
     * or in the other branch). Creation is refused with the matches unless the user confirms.
     */
    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $matches = Patient::query()
            ->where(fn ($q) => $q->whereIn('phone', array_filter([$data['phone'], $data['phone_alt'] ?? null]))
                ->orWhereIn('phone_alt', array_filter([$data['phone'], $data['phone_alt'] ?? null])))
            ->limit(5)
            ->get(['id', 'file_number', 'full_name', 'phone', 'phone_alt', 'birth_year']);

        if ($matches->isNotEmpty() && ! $request->boolean('confirm_duplicate')) {
            return response()->json([
                'message' => __('A patient with this phone number already exists.'),
                'code' => 'possible_duplicate',
                'matches' => $matches,
            ], 409);
        }

        $patient = Patient::create($data + ['created_by' => $request->user()->id]);
        $this->patientMessages($request)->patientRegistered($patient->refresh(), $request->attributes->get('branch_id'));

        return response()->json($patient, 201);
    }

    public function show(Patient $patient): Patient
    {
        return $patient->loadCount(['visits', 'files', 'prescriptions']);
    }

    public function update(Request $request, Patient $patient): Patient
    {
        $patient->update($this->validated($request, $patient));

        return $patient;
    }

    private function validated(Request $request, ?Patient $patient = null): array
    {
        $required = $patient ? 'sometimes' : 'required';

        return $request->validate([
            'full_name' => [$required, 'string', 'max:255'],
            'birth_year' => ['nullable', 'integer', 'between:1900,'.now()->year],
            'gender' => ['nullable', Rule::in(['male', 'female'])],
            'phone' => [$required, 'string', 'regex:/^\+?[0-9]{8,15}$/'],
            'phone_alt' => ['nullable', 'string', 'regex:/^\+?[0-9]{8,15}$/'],
            'referral_source' => ['nullable', Rule::in(self::REFERRAL_SOURCES)],
            'chronic_diseases' => ['nullable', 'array'],
            'chronic_diseases.*' => ['string', 'max:100'],
            'allergies' => ['nullable', 'array'],
            'allergies.*' => ['string', 'max:100'],
            'medical_notes' => ['nullable', 'string', 'max:5000'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'messages_opt_out' => ['sometimes', 'boolean'],
        ]);
    }
}
