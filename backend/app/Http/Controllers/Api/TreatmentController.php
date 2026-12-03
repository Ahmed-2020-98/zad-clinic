<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\Procedure;
use App\Models\TreatmentItem;
use App\Models\User;
use App\Models\Visit;
use App\Services\Inventory;
use App\Services\PatientAccount;
use App\Support\ArabicMoney;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** M-04: dental chart and numbered, reorderable treatment plan. */
class TreatmentController extends Controller
{
    private const WITH = ['procedure:id,name_ar,name_en,category,scope,requires_lab', 'diagnosedBy:id,name', 'performedBy:id,name', 'exceptionBy:id,name'];

    public function index(Patient $patient): array
    {
        return [
            'items' => $patient->hasMany(TreatmentItem::class)->with(self::WITH)->orderBy('position')->orderBy('id')->get(),
            'account' => (new PatientAccount($patient))->summary(),
        ];
    }

    /**
     * The printed invoice: what the patient still needs (planned) or what was done (done), each line with
     * its tooth and price, the total in figures and in Arabic words, and the treating doctor for the letterhead.
     */
    public function invoice(Request $request, Patient $patient): array
    {
        $kind = $request->validate(['kind' => ['required', Rule::in(['planned', 'done'])]])['kind'];
        $items = $patient->hasMany(TreatmentItem::class)
            ->with('procedure:id,name_ar,name_en,scope')
            ->whereIn('status', $kind === 'done' ? ['completed'] : ['diagnosed', 'planned'])
            ->orderBy('position')->orderBy('id')
            ->get();

        $by = $kind === 'done' ? 'performed_by' : 'diagnosed_by';
        $doctorId = $items->countBy($by)->sortDesc()->keys()->first();
        $total = (int) $items->sum('price');

        return [
            'kind' => $kind,
            'patient' => $patient->only(['id', 'full_name', 'file_number', 'age']),
            'doctor' => $doctorId ? User::select(['id', 'name', 'credentials'])->find($doctorId) : null,
            'branch' => Branch::find($request->attributes->get('branch_id'))?->only(['id', 'name_ar', 'name_en', 'address', 'phone', 'whatsapp']),
            'items' => $items->map(fn (TreatmentItem $i) => [
                'id' => $i->id,
                'procedure' => $i->procedure->only(['name_ar', 'name_en']),
                'tooth' => $i->tooth,
                'surfaces' => $i->surfaces,
                'arch' => $i->arch,
                'price' => $i->price,
                'date' => ($kind === 'done' ? $i->performed_at : $i->diagnosed_at)?->toDateString(),
            ])->values(),
            'total' => $total,
            'total_words' => ArabicMoney::words($total),
            'date' => now()->toDateString(),
        ];
    }

    /** Diagnose one procedure on one or more teeth (or an arch / the whole mouth). One plan item per tooth. */
    public function store(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'procedure_id' => ['required', Rule::exists('procedures', 'id')->where('is_active', true)],
            'teeth' => ['array', 'max:32'],
            'teeth.*' => ['integer', 'distinct'],
            'surfaces' => ['nullable', 'string', 'regex:/^[MODBLFIP]{1,5}$/'],
            'arch' => ['nullable', Rule::in(['upper', 'lower'])],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
        $procedure = Procedure::findOrFail($data['procedure_id']);
        $teeth = $data['teeth'] ?? [];

        foreach ($teeth as $tooth) {
            if (! TreatmentItem::isValidTooth($tooth)) {
                throw ValidationException::withMessages(['teeth' => __('Invalid tooth number :tooth.', ['tooth' => $tooth])]);
            }
        }
        $needsTooth = in_array($procedure->scope, ['tooth', 'surface'], true);
        if ($needsTooth && $teeth === []) {
            throw ValidationException::withMessages(['teeth' => __('Choose at least one tooth for this procedure.')]);
        }
        if ($procedure->scope === 'surface' && empty($data['surfaces'])) {
            throw ValidationException::withMessages(['surfaces' => __('Choose the surfaces for this procedure.')]);
        }
        if ($procedure->scope === 'arch' && empty($data['arch'])) {
            throw ValidationException::withMessages(['arch' => __('Choose the arch for this procedure.')]);
        }

        $items = DB::transaction(function () use ($request, $patient, $procedure, $data, $teeth, $needsTooth) {
            $position = (int) TreatmentItem::where('patient_id', $patient->id)->max('position');

            $created = collect();
            foreach ($needsTooth ? $teeth : [null] as $tooth) {
                $created->push(TreatmentItem::create([
                    'patient_id' => $patient->id,
                    'branch_id' => $request->attributes->get('branch_id'),
                    'procedure_id' => $procedure->id,
                    'tooth' => $tooth,
                    'surfaces' => $procedure->scope === 'surface' ? $data['surfaces'] : null,
                    'arch' => $procedure->scope === 'arch' ? $data['arch'] : null,
                    'price' => $procedure->price,
                    'position' => ++$position,
                    'notes' => $data['notes'] ?? null,
                    'diagnosed_by' => $request->user()->id,
                    'diagnosed_at' => now(),
                ]));
            }

            return $created;
        });

        return response()->json(TreatmentItem::with(self::WITH)->whereIn('id', $items->pluck('id'))->orderBy('position')->get(), 201);
    }

    /** Notes, plan status (diagnosed ↔ planned) or cancellation of an open item. */
    public function update(Request $request, TreatmentItem $item): TreatmentItem
    {
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(['diagnosed', 'planned', 'cancelled'])],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
        abort_unless($item->isOpen(), 422, __('A completed or cancelled item cannot be changed.'));
        $item->update($data);

        return $item->load(self::WITH);
    }

    /** Saves the order the doctor dragged the plan into. */
    public function reorder(Request $request, Patient $patient): array
    {
        $data = $request->validate(['ids' => ['required', 'array'], 'ids.*' => ['integer', 'distinct']]);
        $own = TreatmentItem::where('patient_id', $patient->id)->pluck('id')->all();
        if (array_diff($data['ids'], $own) || count($data['ids']) !== count($own)) {
            throw ValidationException::withMessages(['ids' => __('The list must contain every item of this plan exactly once.')]);
        }

        DB::transaction(function () use ($data) {
            foreach ($data['ids'] as $index => $id) {
                TreatmentItem::whereKey($id)->update(['position' => $index + 1]);
            }
        });

        return $this->index($patient);
    }

    /** Reception / admin approve doing an item before it is paid, with a reason (spec: pay-before-service). */
    public function paymentException(Request $request, TreatmentItem $item): TreatmentItem
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:255']]);
        abort_unless($item->isOpen(), 422, __('A completed or cancelled item cannot be changed.'));

        $item->update([
            'payment_exception_by' => $request->user()->id,
            'payment_exception_at' => now(),
            'payment_exception_reason' => $data['reason'],
        ]);

        return $item->load(self::WITH);
    }

    /**
     * Marks the item done and charges it to the patient's account.
     * Pay before service: the patient's credit must cover the price, unless an exception was approved.
     */
    public function complete(Request $request, TreatmentItem $item): JsonResponse
    {
        $data = $request->validate([
            'performed_by' => ['nullable', 'integer', 'exists:users,id'],
            'visit_id' => ['nullable', Rule::exists('visits', 'id')->where('patient_id', $item->patient_id)],
        ]);
        abort_unless($item->isOpen(), 422, __('This item is already completed or cancelled.'));

        $performer = User::find($data['performed_by'] ?? $request->user()->id);
        if (! $performer?->hasRole('doctor')) {
            throw ValidationException::withMessages(['performed_by' => __('Choose the doctor who performed the procedure.')]);
        }

        return DB::transaction(function () use ($request, $item, $data, $performer) {
            // Lock the patient so two completions cannot spend the same credit.
            $patient = Patient::whereKey($item->patient_id)->lockForUpdate()->first();
            $credit = (new PatientAccount($patient))->credit();

            if ($credit < $item->price && ! $item->payment_exception_at) {
                return response()->json([
                    'message' => __('Payment is required before this procedure.'),
                    'code' => 'payment_required',
                    'price' => $item->price,
                    'credit' => $credit,
                    'due' => $item->price - $credit,
                ], 422);
            }

            $item->update([
                'status' => 'completed',
                'performed_by' => $performer->id,
                'performed_at' => now(),
                'visit_id' => $data['visit_id'] ?? $this->openVisitId($item),
            ]);

            if ($item->price > 0) {
                LedgerEntry::create([
                    'patient_id' => $item->patient_id,
                    'branch_id' => $request->attributes->get('branch_id'),
                    'type' => 'charge',
                    'amount' => $item->price,
                    'treatment_item_id' => $item->id,
                    'notes' => $item->procedure->name_ar.($item->tooth ? " ({$item->tooth})" : ''),
                    'created_by' => $request->user()->id,
                ]);
            }

            // M-12: closing the procedure deducts its materials from the clinic's consumable store.
            (new Inventory($request->user()->id))->consume($item);
            $this->patientMessages($request)->procedureCompleted($item, $request->attributes->get('branch_id'));

            return response()->json([
                'item' => $item->load(self::WITH),
                'account' => (new PatientAccount($patient))->summary(),
            ]);
        });
    }

    /** Links the procedure to today's visit of this patient, if one is in progress. */
    private function openVisitId(TreatmentItem $item): ?int
    {
        return Visit::where('patient_id', $item->patient_id)
            ->whereDate('arrived_at', today())
            ->whereIn('status', ['arrived', 'in_progress', 'checked_out'])
            ->latest('arrived_at')
            ->value('id');
    }
}
