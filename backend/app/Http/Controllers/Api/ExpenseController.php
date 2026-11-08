<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\LedgerEntry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** M-11: branch expenses with monthly totals and a spreadsheet export. */
class ExpenseController extends Controller
{
    public function index(Request $request): array
    {
        [$start, $end] = $this->month($request);
        $expenses = Expense::with(['creator:id,name', 'voider:id,name'])
            ->inBranch($request->attributes->get('branch_id'))
            ->whereBetween('spent_on', [$start, $end])
            ->orderByDesc('spent_on')->orderByDesc('id')
            ->get();
        $valid = $expenses->whereNull('voided_at');

        return [
            'month' => $start->format('Y-m'),
            'expenses' => $expenses->values(),
            'total' => $valid->sum('amount'),
            'by_category' => collect(Expense::CATEGORIES)->mapWithKeys(fn ($c) => [$c => $valid->where('category', $c)->sum('amount')]),
        ];
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category' => ['required', Rule::in(Expense::CATEGORIES)],
            'amount' => ['required', 'integer', 'min:100', 'max:1000000000'],
            'spent_on' => ['required', 'date', 'before_or_equal:today'],
            'payee' => ['nullable', 'string', 'max:255'],
            'method' => ['required', Rule::in(LedgerEntry::METHODS)],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $expense = Expense::create($data + ['branch_id' => $request->attributes->get('branch_id'), 'created_by' => $request->user()->id]);

        return response()->json($expense->load('creator:id,name'), 201);
    }

    public function void(Request $request, Expense $expense): Expense
    {
        abort_unless((int) $expense->branch_id === $request->attributes->get('branch_id'), 404);
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:255']]);
        abort_if($expense->voided_at !== null, 422, __('This entry is already voided.'));
        $expense->update(['voided_at' => now(), 'voided_by' => $request->user()->id, 'void_reason' => $data['reason']]);

        return $expense->load(['creator:id,name', 'voider:id,name']);
    }

    /** CSV with a UTF-8 BOM so Excel opens the Arabic text correctly. */
    public function export(Request $request): StreamedResponse
    {
        [$start] = $this->month($request);
        $data = $this->index($request);
        $methods = ['cash' => 'نقدي', 'card' => 'بطاقة', 'instapay' => 'إنستاباي', 'wallet' => 'محفظة', 'transfer' => 'تحويل بنكي'];
        $labels = ['rent' => 'إيجار', 'utilities' => 'مرافق', 'suppliers' => 'موردون', 'marketing' => 'تسويق', 'salaries' => 'رواتب', 'maintenance' => 'صيانة', 'payables' => 'مستحقات', 'other' => 'أخرى'];

        return response()->streamDownload(function () use ($data, $labels, $methods) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['التاريخ', 'البند', 'المبلغ (ج.م)', 'المستفيد', 'طريقة الدفع', 'المرجع', 'ملاحظات', 'سجّله', 'الحالة']);
            foreach ($data['expenses'] as $e) {
                fputcsv($out, [
                    $e->spent_on->toDateString(), $labels[$e->category], number_format($e->amount / 100, 2, '.', ''), $e->payee, $methods[$e->method],
                    $e->reference, $e->notes, $e->creator->name, $e->voided_at ? 'ملغي: '.$e->void_reason : '',
                ]);
            }
            fputcsv($out, []);
            fputcsv($out, ['الإجمالي', '', number_format($data['total'] / 100, 2, '.', '')]);
            fclose($out);
        }, "expenses-{$start->format('Y-m')}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** @return array{0: Carbon, 1: Carbon} */
    private function month(Request $request): array
    {
        $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $start = Carbon::createFromFormat('Y-m-d', ($request->query('month') ?? now()->format('Y-m')).'-01')->startOfDay();

        return [$start, $start->copy()->endOfMonth()];
    }
}
