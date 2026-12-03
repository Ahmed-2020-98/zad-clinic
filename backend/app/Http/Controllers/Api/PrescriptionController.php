<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Drug;
use App\Models\Patient;
use App\Models\Prescription;
use App\Models\PrescriptionTemplate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** M-06: prescriptions, drug catalogue and templates. */
class PrescriptionController extends Controller
{
    public function index(Patient $patient)
    {
        return $patient->prescriptions()->with(['items', 'doctor:id,name'])->latest('id')->get();
    }

    public function show(Prescription $prescription): Prescription
    {
        return $prescription->load(['items', 'doctor:id,name,credentials', 'patient', 'branch']);
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'visit_id' => ['nullable', Rule::exists('visits', 'id')->where('patient_id', $patient->id)],
            'notes' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1', 'max:20'],
            'items.*.drug_id' => ['nullable', 'exists:drugs,id'],
            'items.*.drug_name' => ['required', 'string', 'max:255'],
            'items.*.dose' => ['nullable', 'string', 'max:255'],
            'items.*.frequency' => ['nullable', 'string', 'max:255'],
            'items.*.duration' => ['nullable', 'string', 'max:255'],
            'items.*.instructions' => ['nullable', 'string', 'max:255'],
        ]);

        $prescription = DB::transaction(function () use ($request, $patient, $data) {
            $prescription = $patient->prescriptions()->create([
                'doctor_id' => $request->user()->id,
                'branch_id' => $request->attributes->get('branch_id'),
                'visit_id' => $data['visit_id'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            foreach (array_values($data['items']) as $position => $item) {
                $prescription->items()->create($item + ['position' => $position]);
            }

            return $prescription;
        });

        activity('prescriptions')->performedOn($prescription)->causedBy($request->user())->log('issued');

        return response()->json($prescription->load(['items', 'doctor:id,name']), 201);
    }

    public function drugs(Request $request)
    {
        return Drug::query()
            ->where('is_active', true)
            ->when($request->query('q'), fn ($q, $v) => $q->where('name', 'like', "%{$v}%"))
            ->orderBy('name')
            ->get();
    }

    public function storeDrug(Request $request): JsonResponse
    {
        $drug = Drug::create($request->validate([
            'name' => ['required', 'string', 'max:255', 'unique:drugs,name'],
            'form' => ['nullable', 'string', 'max:50'],
            'default_dose' => ['nullable', 'string', 'max:255'],
            'default_frequency' => ['nullable', 'string', 'max:255'],
            'default_duration' => ['nullable', 'string', 'max:255'],
            'default_instructions' => ['nullable', 'string', 'max:255'],
        ]));

        return response()->json($drug, 201);
    }

    public function updateDrug(Request $request, Drug $drug): Drug
    {
        $drug->update($request->validate([
            'name' => ['sometimes', 'string', 'max:255', Rule::unique('drugs', 'name')->ignore($drug)],
            'form' => ['nullable', 'string', 'max:50'],
            'default_dose' => ['nullable', 'string', 'max:255'],
            'default_frequency' => ['nullable', 'string', 'max:255'],
            'default_duration' => ['nullable', 'string', 'max:255'],
            'default_instructions' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
        ]));

        return $drug;
    }

    /** Catalogue view for managers, including inactive drugs. */
    public function allDrugs()
    {
        return Drug::query()->orderByDesc('is_active')->orderBy('name')->get();
    }

    public function templates()
    {
        return PrescriptionTemplate::query()->orderBy('name')->get();
    }

    public function storeTemplate(Request $request): JsonResponse
    {
        $template = PrescriptionTemplate::create($this->templateData($request));

        return response()->json($template, 201);
    }

    public function updateTemplate(Request $request, PrescriptionTemplate $template): PrescriptionTemplate
    {
        $template->update($this->templateData($request));

        return $template;
    }

    /** Templates are presets, not medical records, so they may be removed. */
    public function destroyTemplate(PrescriptionTemplate $template): JsonResponse
    {
        $template->delete();

        return response()->json(['ok' => true]);
    }

    private function templateData(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.drug_id' => ['nullable', 'exists:drugs,id'],
            'items.*.drug_name' => ['required', 'string', 'max:255'],
            'items.*.dose' => ['nullable', 'string'],
            'items.*.frequency' => ['nullable', 'string'],
            'items.*.duration' => ['nullable', 'string'],
            'items.*.instructions' => ['nullable', 'string'],
        ]);
    }
}
