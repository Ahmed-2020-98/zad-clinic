<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Installment;
use App\Models\InstallmentPlan;
use App\Models\LedgerEntry;
use App\Models\Patient;
use App\Models\TreatmentItem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * M-08: installment plans. A plan covers chosen open procedures: creating it approves their
 * pay-before-service exception. Collecting an installment records a real payment in the ledger.
 */
class InstallmentController extends Controller
{
    private const WITH = ['installments', 'items:id,procedure_id,tooth,price,status', 'items.procedure:id,name_ar,name_en', 'creator:id,name'];

    public function index(Patient $patient)
    {
        return InstallmentPlan::with(self::WITH)->where('patient_id', $patient->id)->latest()->get();
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'item_ids' => ['required', 'array', 'min:1'],
            'item_ids.*' => ['integer', 'distinct'],
            'count' => ['required', 'integer', 'min:2', 'max:36'],
            'first_due_on' => ['required', 'date', 'after_or_equal:today'],
            'down_payment' => ['nullable', 'integer', 'min:0'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $items = TreatmentItem::where('patient_id', $patient->id)->whereIn('id', $data['item_ids'])->whereIn('status', ['diagnosed', 'planned'])->get();
        if ($items->count() !== count($data['item_ids'])) {
            throw ValidationException::withMessages(['item_ids' => __('Choose open procedures of this patient only.')]);
        }
        if (DB::table('installment_plan_items')->whereIn('treatment_item_id', $items->pluck('id'))
            ->join('installment_plans', 'installment_plans.id', '=', 'installment_plan_id')->where('installment_plans.status', 'active')->exists()) {
            throw ValidationException::withMessages(['item_ids' => __('Some procedures are already in an active installment plan.')]);
        }

        $total = (int) $items->sum('price');
        $down = (int) ($data['down_payment'] ?? 0);
        if ($down >= $total) {
            throw ValidationException::withMessages(['down_payment' => __('The down payment must be less than the total.')]);
        }

        $plan = DB::transaction(function () use ($request, $patient, $data, $items, $total, $down) {
            $plan = InstallmentPlan::create([
                'patient_id' => $patient->id,
                'branch_id' => $request->attributes->get('branch_id'),
                'total' => $total,
                'notes' => $data['notes'] ?? null,
                'created_by' => $request->user()->id,
            ]);
            $plan->items()->attach($items->pluck('id'));

            // Equal monthly dues; the last one absorbs the rounding remainder.
            $rest = $total - $down;
            $each = intdiv($rest, $data['count']);
            $first = Carbon::parse($data['first_due_on']);
            $number = 1;
            if ($down > 0) {
                $plan->installments()->create(['number' => $number++, 'due_on' => today(), 'amount' => $down]);
            }
            for ($i = 0; $i < $data['count']; $i++) {
                $plan->installments()->create([
                    'number' => $number++,
                    'due_on' => $first->copy()->addMonthsNoOverflow($i),
                    'amount' => $i === $data['count'] - 1 ? $rest - $each * ($data['count'] - 1) : $each,
                ]);
            }

            $items->each->update([
                'payment_exception_by' => $request->user()->id,
                'payment_exception_at' => now(),
                'payment_exception_reason' => __('Installment plan #:id', ['id' => $plan->id]),
            ]);

            return $plan;
        });

        return response()->json($plan->load(self::WITH), 201);
    }

    /** Collects one installment as a payment and marks it paid; closes the plan when all are paid. */
    public function collect(Request $request, Installment $installment): JsonResponse
    {
        $data = $request->validate([
            'method' => ['required', Rule::in(LedgerEntry::METHODS)],
            'reference' => ['nullable', 'string', 'max:100'],
        ]);
        $plan = $installment->plan;
        abort_unless($plan->status === 'active', 422, __('This installment plan is not active.'));
        abort_if($installment->paid_at !== null, 422, __('This installment is already paid.'));

        DB::transaction(function () use ($request, $installment, $plan, $data) {
            $entry = LedgerEntry::create([
                'patient_id' => $plan->patient_id,
                'branch_id' => $request->attributes->get('branch_id'),
                'type' => 'payment',
                'amount' => $installment->amount,
                'method' => $data['method'],
                'reference' => $data['reference'] ?? null,
                'notes' => __('Installment :n of plan #:id', ['n' => $installment->number, 'id' => $plan->id]),
                'created_by' => $request->user()->id,
            ]);
            $installment->update(['paid_at' => now(), 'ledger_entry_id' => $entry->id]);
            if ($plan->installments()->whereNull('paid_at')->doesntExist()) {
                $plan->update(['status' => 'completed']);
            }
        });

        return response()->json($plan->fresh()->load(self::WITH));
    }

    public function cancel(Request $request, InstallmentPlan $plan): InstallmentPlan
    {
        abort_unless($plan->status === 'active', 422, __('This installment plan is not active.'));
        $plan->update(['status' => 'cancelled']);

        return $plan->load(self::WITH);
    }

    /**
     * Branch view for a month: expected collection, collected so far, and every overdue installment
     * (from any month) still unpaid — the alert stays until collection is recorded (spec).
     */
    public function overview(Request $request): array
    {
        $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $start = Carbon::createFromFormat('Y-m-d', ($request->query('month') ?? now()->format('Y-m')).'-01')->startOfDay();
        $branch = $request->attributes->get('branch_id');
        $base = fn () => Installment::query()
            ->whereHas('plan', fn ($q) => $q->where('branch_id', $branch)->where('status', '!=', 'cancelled'))
            ->with(['plan:id,patient_id,branch_id', 'plan.patient:id,file_number,full_name,phone']);

        $month = $base()->whereBetween('due_on', [$start, $start->copy()->endOfMonth()])->orderBy('due_on')->get();

        return [
            'month' => $start->format('Y-m'),
            'expected' => $month->sum('amount'),
            'collected' => $month->whereNotNull('paid_at')->sum('amount'),
            'installments' => $month->values(),
            'overdue' => $base()->whereNull('paid_at')->whereDate('due_on', '<', today())->orderBy('due_on')->get(),
        ];
    }
}
