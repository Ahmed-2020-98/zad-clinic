<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Lab;
use App\Models\LabCase;
use App\Models\LabPrice;
use App\Models\Patient;
use App\Models\TreatmentItem;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** M-10: labs, their price lists, and cases sent → received → delivered. */
class LabController extends Controller
{
    private const WITH = ['lab:id,name', 'patient:id,file_number,full_name,phone', 'doctor:id,name', 'treatmentItem:id,tooth,procedure_id', 'treatmentItem.procedure:id,name_ar,name_en'];

    public function labs()
    {
        return Lab::with('prices.procedure:id,name_ar,name_en')->orderByDesc('is_active')->orderBy('name')->get();
    }

    public function storeLab(Request $request): JsonResponse
    {
        return response()->json(Lab::create($this->labData($request)), 201);
    }

    public function updateLab(Request $request, Lab $lab): Lab
    {
        $lab->update($this->labData($request, $lab));

        return $lab->load('prices.procedure:id,name_ar,name_en');
    }

    /** Replaces the lab's whole price list. */
    public function prices(Request $request, Lab $lab): Lab
    {
        $data = $request->validate([
            'prices' => ['present', 'array'],
            'prices.*.procedure_id' => ['required', 'distinct', Rule::exists('procedures', 'id')],
            'prices.*.price' => ['required', 'integer', 'min:0', 'max:100000000'],
        ]);
        DB::transaction(function () use ($lab, $data) {
            $lab->prices()->delete();
            foreach ($data['prices'] as $p) {
                $lab->prices()->create($p);
            }
        });
        activity('labs')->performedOn($lab)->causedBy($request->user())->withProperties(['prices' => $data['prices']])->log('price_list_updated');

        return $lab->load('prices.procedure:id,name_ar,name_en');
    }

    /** Cases of the current branch; open ones first, overdue flagged. */
    public function cases(Request $request)
    {
        $request->validate(['status' => ['nullable', 'string'], 'patient_id' => ['nullable', 'integer']]);

        return LabCase::with(self::WITH)
            ->inBranch($request->attributes->get('branch_id'))
            ->when($request->query('patient_id'), fn ($q, $v) => $q->where('patient_id', $v))
            ->when($request->query('status'), fn ($q, $v) => $q->whereIn('status', explode(',', $v)))
            ->orderByRaw("CASE status WHEN 'sent' THEN 0 WHEN 'received' THEN 1 WHEN 'delivered' THEN 2 ELSE 3 END")
            ->orderBy('due_on')
            ->latest('id')
            ->limit(300)
            ->get();
    }

    public function storeCase(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'lab_id' => ['required', Rule::exists('labs', 'id')->where('is_active', true)],
            'treatment_item_id' => ['nullable', Rule::exists('treatment_items', 'id')->where('patient_id', $patient->id)],
            'doctor_id' => ['nullable', 'integer', 'exists:users,id'],
            'description' => ['required_without:treatment_item_id', 'nullable', 'string', 'max:255'],
            'shade' => ['nullable', 'string', 'max:20'],
            'cost' => ['nullable', 'integer', 'min:0', 'max:100000000'],
            'sent_on' => ['nullable', 'date', 'before_or_equal:today'],
            'due_on' => ['nullable', 'date', 'after_or_equal:today'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $item = isset($data['treatment_item_id']) ? TreatmentItem::with('procedure')->find($data['treatment_item_id']) : null;
        $doctor = User::find($data['doctor_id'] ?? $item?->diagnosed_by ?? $request->user()->id);
        if (! $doctor?->hasRole('doctor')) {
            throw ValidationException::withMessages(['doctor_id' => __('The selected user is not a doctor.')]);
        }
        // Cost defaults to the lab's price for this procedure.
        $cost = $data['cost'] ?? ($item ? LabPrice::where('lab_id', $data['lab_id'])->where('procedure_id', $item->procedure_id)->value('price') : null);
        if ($cost === null) {
            throw ValidationException::withMessages(['cost' => __('Enter the lab cost: this lab has no price for this procedure.')]);
        }

        $case = LabCase::create([
            'patient_id' => $patient->id,
            'branch_id' => $request->attributes->get('branch_id'),
            'lab_id' => $data['lab_id'],
            'treatment_item_id' => $item?->id,
            'doctor_id' => $doctor->id,
            'description' => $data['description'] ?? ($item->procedure->name_ar.($item->tooth ? " ({$item->tooth})" : '')),
            'shade' => $data['shade'] ?? null,
            'cost' => $cost,
            'sent_on' => $data['sent_on'] ?? today(),
            'due_on' => $data['due_on'] ?? null,
            'notes' => $data['notes'] ?? null,
            'created_by' => $request->user()->id,
        ]);

        return response()->json($case->load(self::WITH), 201);
    }

    public function updateCase(Request $request, LabCase $case): LabCase
    {
        abort_unless((int) $case->branch_id === $request->attributes->get('branch_id'), 404);
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(array_keys(LabCase::TRANSITIONS))],
            'cost' => ['sometimes', 'integer', 'min:0', 'max:100000000'],
            'due_on' => ['nullable', 'date'],
            'shade' => ['nullable', 'string', 'max:20'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        if (isset($data['status']) && $data['status'] !== $case->status) {
            abort_unless(in_array($data['status'], LabCase::TRANSITIONS[$case->status], true), 422, __('A lab case cannot move from :from to :to.', ['from' => $case->status, 'to' => $data['status']]));
            $stamp = ['received' => 'received_on', 'delivered' => 'delivered_on'][$data['status']] ?? null;
            if ($stamp) {
                $data[$stamp] = today();
            }
        }
        $case->update($data);

        return $case->load(self::WITH);
    }

    private function labData(Request $request, ?Lab $lab = null): array
    {
        return $request->validate([
            'name' => [$lab ? 'sometimes' : 'required', 'string', 'max:255', Rule::unique('labs', 'name')->ignore($lab)],
            'phone' => ['nullable', 'regex:/^\+?[0-9]{8,15}$/'],
            'contact_person' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
