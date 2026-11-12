<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Services\Reports;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** M-16: management reports for any period, one branch or the whole centre. */
class ReportController extends Controller
{
    public function overview(Request $request): array
    {
        [$from, $to, $branchIds] = $this->scope($request);

        return (new Reports($from, $to, $branchIds))->overview($request->user()->can('reports.profit'))
            + ['branches' => Branch::whereIn('id', $branchIds)->orderBy('id')->get(['id', 'code', 'name_ar', 'name_en'])];
    }

    /** The same report as a spreadsheet (CSV with a BOM so Excel reads Arabic correctly). */
    public function export(Request $request): StreamedResponse
    {
        [$from, $to, $branchIds] = $this->scope($request);
        $report = (new Reports($from, $to, $branchIds))->overview($request->user()->can('reports.profit'));
        $egp = fn (int $piasters) => number_format($piasters / 100, 2, '.', '');
        $branches = Branch::whereIn('id', $branchIds)->pluck('name_ar', 'id');
        $categories = trans('reports.categories', [], 'ar'); // the export is in Arabic whatever the UI language

        return response()->streamDownload(function () use ($report, $egp, $branches, $categories, $from, $to) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            $row = fn (array $cells) => fputcsv($out, $cells);
            $s = $report['summary'];

            $row(['تقرير مركز زاد', $from.' → '.$to, $branches->implode('، ')]);
            $row([]);
            $row(['الملخص']);
            foreach ([
                ['قيمة الإجراءات', $egp($s['revenue'])], ['الخصومات', $egp($s['discounts'])], ['تكلفة المعامل', $egp($s['lab'])],
                ['صافي الإيراد', $egp($s['net'])], ['التحصيل', $egp($s['collections'])], ['المصروفات', $egp($s['expenses'])],
                ['عدد الإجراءات', $s['procedures']], ['مرضى اتعالجوا', $s['patients_treated']], ['مرضى جدد', $s['new_patients']],
                ['الزيارات', $s['visits']], ['حالات تقويم جديدة', $s['new_ortho_cases']],
                ['أقساط متأخرة (عدد)', $report['installments_overdue']['count']], ['أقساط متأخرة (مبلغ)', $egp($report['installments_overdue']['amount'])],
            ] as $line) {
                $row($line);
            }
            if ($p = $report['profit']) {
                $row([]);
                $row(['ربح المركز']);
                foreach ([['صافي الإيراد', $p['net_revenue']], ['مستحقات الأطباء', $p['doctor_pay']], ['المصروفات', $p['expenses']], ['المستهلكات', $p['consumables']], ['الربح', $p['profit']]] as [$k, $v]) {
                    $row([$k, $egp($v)]);
                }
            }

            $table = function (string $title, string $first, iterable $rows, callable $label) use ($row, $egp) {
                $row([]);
                $row([$title]);
                $row([$first, 'الحالات', 'القيمة', 'الخصومات', 'المعمل', 'الصافي']);
                foreach ($rows as $r) {
                    $row([$label($r), $r['cases'], $egp($r['revenue']), $egp($r['discounts']), $egp($r['lab']), $egp($r['net'])]);
                }
            };
            $table('حسب نوع الحالة', 'النوع', $report['by_category'], fn ($r) => $categories[$r['category']] ?? $r['category']);
            $table('حسب الطبيب', 'الطبيب', $report['by_doctor'], fn ($r) => $r['doctor']['name']);
            $table('حسب الفرع', 'الفرع', $report['by_branch'], fn ($r) => $branches[$r['branch_id']] ?? $r['branch_id']);
            $table('أعلى الإجراءات', 'الإجراء', $report['top_procedures'], fn ($r) => $r['procedure']['name_ar']);
            fclose($out);
        }, "zad-report-{$from}-{$to}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** `branch=all` covers both branches for people who see both; otherwise the current branch. */
    private function scope(Request $request): array
    {
        $data = $request->validate([
            'from' => ['required', 'date'],
            'to' => ['required', 'date', 'after_or_equal:from', 'before_or_equal:'.now()->addYear()->toDateString()],
            'branch' => ['nullable', 'in:all,current'],
        ]);
        $user = $request->user();
        $branchIds = ($data['branch'] ?? 'current') === 'all' && $user->seesAllBranches()
            ? Branch::where('is_active', true)->pluck('id')->all()
            : [$request->attributes->get('branch_id')];

        return [$data['from'], $data['to'], $branchIds];
    }
}
