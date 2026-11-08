<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DoctorCompensation;
use App\Models\DoctorPayout;
use App\Models\LedgerEntry;
use App\Models\User;
use App\Services\DoctorEarnings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * M-09: doctor earnings per month, compensation schemes and payouts.
 * Center profit is only shown with reports.profit (spec: the admin sees everything except profit).
 */
class EarningsController extends Controller
{
    /** All doctors' totals for a month. */
    public function index(Request $request): array
    {
        $month = $this->month($request);
        $doctors = User::role('doctor')->orderBy('name')->get();

        return [
            'month' => $month,
            'doctors' => $doctors->map(function (User $doctor) use ($request, $month) {
                $report = (new DoctorEarnings($doctor, $month))->report();

                return [
                    'doctor' => $report['doctor'],
                    'scheme' => $report['compensation']?->scheme,
                    'totals' => $this->hideProfit($request, $report['totals']),
                    'missing_rates' => $report['missing_rates'],
                ];
            })->values(),
        ];
    }

    /** One doctor's month, case by case. Doctors may open their own (earnings.own). */
    public function show(Request $request, User $doctor): array
    {
        $user = $request->user();
        abort_unless($user->can('earnings.view') || ($user->can('earnings.own') && $user->is($doctor)), 403);
        abort_unless($doctor->hasRole('doctor'), 404);

        $report = (new DoctorEarnings($doctor, $this->month($request)))->report();
        $report['totals'] = $this->hideProfit($request, $report['totals']);
        if (! $user->can('reports.profit')) {
            $report['rows'] = $report['rows']->map(fn ($r) => collect($r)->except('center_share')->all());
        }

        return $report;
    }

    public function compensations(User $doctor)
    {
        return DoctorCompensation::with('rates')->where('user_id', $doctor->id)->latest('effective_from')->get();
    }

    public function storeCompensation(Request $request, User $doctor): JsonResponse
    {
        abort_unless($doctor->hasRole('doctor'), 422, __('The selected user is not a doctor.'));
        $data = $request->validate([
            'scheme' => ['required', Rule::in(DoctorCompensation::SCHEMES)],
            'percentage' => ['required_if:scheme,percentage', 'nullable', 'integer', 'min:1', 'max:10000'],
            'salary' => ['required_if:scheme,salary,salary_target', 'nullable', 'integer', 'min:0'],
            'target' => ['required_if:scheme,salary_target', 'nullable', 'integer', 'min:0'],
            'bonus_percentage' => ['required_if:scheme,salary_target', 'nullable', 'integer', 'min:1', 'max:10000'],
            'rates' => ['required_if:scheme,per_piece', 'array'],
            'rates.*.procedure_id' => ['required', 'distinct', 'exists:procedures,id'],
            'rates.*.amount' => ['required', 'integer', 'min:0'],
            'effective_from' => ['required', 'date', Rule::unique('doctor_compensations')->where('user_id', $doctor->id)],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $comp = DB::transaction(function () use ($request, $doctor, $data) {
            $fields = ['percentage' => null, 'salary' => null, 'target' => null, 'bonus_percentage' => null];
            $keep = ['percentage' => ['percentage'], 'salary' => ['salary'], 'salary_target' => ['salary', 'target', 'bonus_percentage'], 'per_piece' => []][$data['scheme']];
            foreach ($keep as $k) {
                $fields[$k] = $data[$k];
            }
            $comp = DoctorCompensation::create($fields + [
                'user_id' => $doctor->id,
                'scheme' => $data['scheme'],
                'effective_from' => $data['effective_from'],
                'notes' => $data['notes'] ?? null,
                'created_by' => $request->user()->id,
            ]);
            if ($data['scheme'] === 'per_piece') {
                $comp->rates()->createMany($data['rates']);
            }

            return $comp;
        });

        return response()->json($comp->load('rates'), 201);
    }

    /** Records money paid to the doctor; cannot exceed what is still owed for that month. */
    public function payout(Request $request, User $doctor): JsonResponse
    {
        $data = $request->validate([
            'month' => ['required', 'date_format:Y-m'],
            'amount' => ['required', 'integer', 'min:100'],
            'method' => ['required', Rule::in(LedgerEntry::METHODS)],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $remaining = (new DoctorEarnings($doctor, $data['month']))->report()['totals']['remaining'];
        if ($data['amount'] > $remaining) {
            throw ValidationException::withMessages(['amount' => __('The payout is larger than what is still owed for this month.')]);
        }

        $payout = DoctorPayout::create($data + ['user_id' => $doctor->id, 'created_by' => $request->user()->id]);

        return response()->json($payout->load('creator:id,name'), 201);
    }

    private function hideProfit(Request $request, array $totals): array
    {
        return $request->user()->can('reports.profit') ? $totals : collect($totals)->except('center_profit')->all();
    }

    private function month(Request $request): string
    {
        $request->validate(['month' => ['nullable', 'date_format:Y-m']]);

        return $request->query('month') ?? now()->format('Y-m');
    }
}
