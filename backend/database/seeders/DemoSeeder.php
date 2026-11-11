<?php

namespace Database\Seeders;

use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Contact;
use App\Models\DoctorCompensation;
use App\Models\EmployeeContract;
use App\Models\EmployeeProfile;
use App\Models\InstallmentPlan;
use App\Models\InventoryItem;
use App\Models\Lab;
use App\Models\LabPrice;
use App\Models\Lead;
use App\Models\OrthoCase;
use App\Models\Patient;
use App\Models\Procedure;
use App\Models\ProcedureComponent;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\TaskTemplate;
use App\Models\TreatmentItem;
use App\Models\User;
use App\Services\Inventory;
use App\Services\TaskGenerator;
use Illuminate\Database\Seeder;

/**
 * Development and demo data only. Every account uses the password "password".
 */
class DemoSeeder extends Seeder
{
    public function run(): void
    {
        $mn = Branch::where('code', 'MN')->first();
        $ms = Branch::where('code', 'MS')->first();
        // Placeholders until the client sends the real addresses and numbers (they appear in patient messages).
        foreach ([$mn, $ms] as $b) {
            $b->update(['address' => $b->address ?? 'عنوان الفرع (تجريبي)', 'phone' => $b->phone ?? '0500000000']);
        }

        $make = function (string $name, string $phone, string $role, array $branches) {
            $user = User::updateOrCreate(['phone' => $phone], [
                'name' => $name, 'email' => "{$role}.{$phone}@zad.test", 'password' => 'password',
            ]);
            $user->syncRoles([$role]);
            $user->branches()->sync(collect($branches)->pluck('id'));

            return $user;
        };

        $make('د. محمد عبدالغني', '01000000001', 'owner', [$mn, $ms]);
        $make('أدمن المركز', '01000000002', 'admin', [$mn, $ms]);
        $ahmed = $make('د. أحمد سمير', '01000000003', 'doctor', [$mn, $ms]);
        $sara = $make('د. سارة علي', '01000000004', 'doctor', [$mn]);

        // Weekly hours (0 = Sunday): Dr. Ahmed in Monyet El-Nasr Sun–Thu, Mansoura on Saturday.
        $shift = fn (User $doctor, Branch $branch, array $days, string $from, string $to) => collect($days)->each(
            fn ($d) => $doctor->schedules()->firstOrCreate(['branch_id' => $branch->id, 'weekday' => $d, 'starts_at' => $from], ['ends_at' => $to])
        );
        $shift($ahmed, $mn, [0, 1, 2, 3, 4], '10:00', '16:00');
        $shift($ahmed, $ms, [6], '12:00', '20:00');
        $shift($sara, $mn, [6, 0, 1, 2, 3], '14:00', '21:00');
        $make('استقبال منية النصر', '01000000005', 'reception', [$mn]);
        $make('استقبال المنصورة', '01000000006', 'reception', [$ms]);
        $make('مساعدة منية النصر', '01000000007', 'assistant', [$mn]);

        // DEMO prices only (EGP → piasters). The real price list comes from the center (roadmap: waiting on client).
        $procedures = [
            ['كشف واستشارة', 'Consultation', 'diagnostic', 'mouth', 200],
            ['أشعة بانوراما', 'Panoramic X-ray', 'diagnostic', 'mouth', 300],
            ['تنظيف جير وتلميع', 'Scaling & polishing', 'preventive', 'mouth', 500],
            ['فلورايد', 'Fluoride', 'preventive', 'mouth', 300],
            ['حشو كومبوزيت', 'Composite filling', 'restorative', 'surface', 800],
            ['حشو عصب', 'Root canal treatment', 'endodontic', 'tooth', 1500],
            ['خلع عادي', 'Simple extraction', 'surgery', 'tooth', 400],
            ['خلع جراحي', 'Surgical extraction', 'surgery', 'tooth', 1200],
            ['تاج زيركون', 'Zirconia crown', 'prosthodontic', 'tooth', 4000, true],
            ['تاج بورسلين', 'PFM crown', 'prosthodontic', 'tooth', 2500, true],
            ['زراعة سن', 'Dental implant', 'surgery', 'tooth', 15000, false, true],
            ['دعامة وتاج على زرعة', 'Implant abutment and crown', 'prosthodontic', 'tooth', 6000, true, true],
            ['تبييض', 'Whitening', 'cosmetic', 'mouth', 3000],
            ['تقويم ثابت', 'Fixed orthodontics', 'orthodontic', 'arch', 12500],
            ['حشو أسنان لبنية', 'Primary tooth filling', 'pediatric', 'tooth', 400],
        ];
        foreach ($procedures as $p) {
            Procedure::updateOrCreate(['name_ar' => $p[0]], [
                'name_en' => $p[1], 'category' => $p[2], 'scope' => $p[3], 'price' => $p[4] * 100, 'requires_lab' => $p[5] ?? false, 'is_implant' => $p[6] ?? false,
            ]);
        }

        // Demo pay schemes: Dr. Ahmed 20% of the net after lab (proposal example), Dr. Sara salary + 10% above target.
        $owner = User::where('phone', '01000000001')->first();
        DoctorCompensation::firstOrCreate(['user_id' => $ahmed->id, 'effective_from' => '2026-01-01'], ['scheme' => 'percentage', 'percentage' => 2000, 'created_by' => $owner->id]);
        DoctorCompensation::firstOrCreate(['user_id' => $sara->id, 'effective_from' => '2026-01-01'], ['scheme' => 'salary_target', 'salary' => 800000, 'target' => 3000000, 'bonus_percentage' => 1000, 'created_by' => $owner->id]);

        $lab = Lab::firstOrCreate(['name' => 'معمل تجريبي'], ['phone' => '0500000000']);
        foreach (['تاج زيركون' => 1200, 'تاج بورسلين' => 600] as $name => $egp) {
            LabPrice::updateOrCreate(['lab_id' => $lab->id, 'procedure_id' => Procedure::where('name_ar', $name)->value('id')], ['price' => $egp * 100]);
        }

        // Demo inventory: items, what each procedure uses, opening stock in the main stores, and levels.
        $items = [
            'سرنجة حشو عصب' => ['سرنجة', 150, ['حشو عصب' => 0.25]],
            'كومبوزيت' => ['أنبوبة', 400, ['حشو كومبوزيت' => 0.1, 'حشو أسنان لبنية' => 0.05]],
            'بنج كاربيول' => ['كاربيول', 15, ['حشو عصب' => 1, 'خلع عادي' => 1, 'خلع جراحي' => 2, 'حشو كومبوزيت' => 1]],
            'جوانتي' => ['علبة', 180, ['كشف واستشارة' => 0.02, 'حشو عصب' => 0.02, 'خلع عادي' => 0.02]],
        ];
        $inv = new Inventory($owner->id);
        foreach ($items as $name => [$unit, $cost, $uses]) {
            $item = InventoryItem::firstOrCreate(['name' => $name], ['unit' => $unit]);
            foreach ($uses as $procedure => $qty) {
                ProcedureComponent::updateOrCreate(['procedure_id' => Procedure::where('name_ar', $procedure)->value('id'), 'item_id' => $item->id], ['qty' => (int) round($qty * 10000)]);
            }
            foreach ([$mn, $ms] as $branch) {
                $main = Store::where('branch_id', $branch->id)->where('type', 'main')->first();
                if (! StockMovement::where('store_id', $main->id)->where('item_id', $item->id)->exists()) {
                    $inv->receive($main, $item->id, 20 * 10000, $cost * 100, notes: 'جرد افتتاحي تجريبي');
                }
                $main->levels()->updateOrCreate(['item_id' => $item->id], ['min_qty' => 5 * 10000, 'par_qty' => 20 * 10000]);
                Store::where('branch_id', $branch->id)->where('type', 'sub')->first()->levels()->updateOrCreate(['item_id' => $item->id], ['min_qty' => 3 * 10000, 'par_qty' => 8 * 10000]);
                foreach (Store::where('branch_id', $branch->id)->where('type', 'consumable')->get() as $store) {
                    $store->levels()->updateOrCreate(['item_id' => $item->id], ['min_qty' => 1 * 10000, 'par_qty' => 2 * 10000]);
                }
            }
        }

        $patients = [
            ['full_name' => 'محمود أحمد محمد السيد', 'birth_year' => 1988, 'gender' => 'male', 'phone' => '01112345678', 'referral_source' => 'facebook', 'allergies' => ['Penicillin']],
            ['full_name' => 'منى إبراهيم عبدالله حسن', 'birth_year' => 1995, 'gender' => 'female', 'phone' => '01223456789', 'referral_source' => 'friend', 'chronic_diseases' => ['ضغط']],
            ['full_name' => 'يوسف خالد محمود علي', 'birth_year' => 2014, 'gender' => 'male', 'phone' => '01034567890', 'referral_source' => 'google'],
        ];
        foreach ($patients as $p) {
            Patient::firstOrCreate(['phone' => $p['phone']], $p);
        }

        $this->leakageCases($mn, $ahmed);
        $this->hrTasksAndCrm($mn);
    }

    /** P6 demo: one case of each leakage alert in Monyet El-Nasr. Created once, then left to age. */
    private function leakageCases(Branch $mn, User $doctor): void
    {
        $clinic = $mn->clinics()->orderBy('id')->first();
        $attended = fn (Patient $p, int $daysAgo) => Appointment::create([
            'branch_id' => $mn->id, 'clinic_id' => $clinic->id, 'doctor_id' => $doctor->id, 'patient_id' => $p->id,
            'starts_at' => now()->subDays($daysAgo)->setTime(11, 0), 'ends_at' => now()->subDays($daysAgo)->setTime(11, 30), 'status' => 'attended',
        ]);

        $ortho = Patient::firstOrCreate(['phone' => '01055551111'], ['full_name' => 'رانيا سعيد محمد عبده', 'birth_year' => 2005, 'gender' => 'female', 'referral_source' => 'instagram']);
        if ($ortho->wasRecentlyCreated) {
            OrthoCase::create(['patient_id' => $ortho->id, 'branch_id' => $mn->id, 'doctor_id' => $doctor->id, 'appliance' => 'fixed_metal', 'started_on' => now()->subDays(120)]);
            $attended($ortho, 42);
        }

        $implant = Patient::firstOrCreate(['phone' => '01055552222'], ['full_name' => 'كريم عادل حسن فؤاد', 'birth_year' => 1979, 'gender' => 'male', 'referral_source' => 'friend']);
        if ($implant->wasRecentlyCreated) {
            $procedure = Procedure::where('name_ar', 'دعامة وتاج على زرعة')->first();
            TreatmentItem::create([
                'patient_id' => $implant->id, 'branch_id' => $mn->id, 'procedure_id' => $procedure->id, 'tooth' => 46, 'status' => 'planned',
                'position' => 1, 'price' => $procedure->price, 'diagnosed_by' => $doctor->id, 'diagnosed_at' => now()->subDays(35),
            ]);
            $attended($implant, 35);
        }

        $installment = Patient::firstOrCreate(['phone' => '01055553333'], ['full_name' => 'نهى طارق علي مصطفى', 'birth_year' => 1991, 'gender' => 'female', 'referral_source' => 'google']);
        if ($installment->wasRecentlyCreated) {
            $plan = InstallmentPlan::create(['patient_id' => $installment->id, 'branch_id' => $mn->id, 'total' => 900000, 'created_by' => $doctor->id]);
            foreach ([-20, 10, 40] as $i => $days) {
                $plan->installments()->create(['number' => $i + 1, 'due_on' => today()->addDays($days), 'amount' => 300000]);
            }
        }
    }

    /** P7 demo: recurring tasks, an employee file, the phone directory and leads from several sources. */
    private function hrTasksAndCrm(Branch $mn): void
    {
        $admin = User::where('phone', '01000000002')->first();
        $reception = User::where('phone', '01000000005')->first();
        $assistant = User::where('phone', '01000000007')->first();

        foreach ([
            ['تعقيم الأدوات وتشغيل الأوتوكلاف', $assistant, 'daily', null, null, 'high'],
            ['مراجعة مواعيد بكرة والاتصال بالمرضى', $reception, 'daily', null, null, 'normal'],
            ['جرد مستهلك العيادات', $assistant, 'weekly', 4, null, 'normal'],
            ['تقفيل الخزينة الشهري ومراجعة المصروفات', $reception, 'monthly', null, 1, 'high'],
        ] as [$title, $who, $recurrence, $weekday, $monthDay, $priority]) {
            TaskTemplate::firstOrCreate(['branch_id' => $mn->id, 'title' => $title], [
                'assignee_id' => $who->id, 'recurrence' => $recurrence, 'weekday' => $weekday, 'month_day' => $monthDay,
                'priority' => $priority, 'created_by' => $admin->id,
            ]);
        }
        TaskGenerator::forDay(today(), $mn->id);

        foreach ([[$reception, 'موظفة استقبال', 650000], [$assistant, 'مساعدة طبيب أسنان', 550000]] as [$user, $title, $salary]) {
            EmployeeProfile::firstOrCreate(['user_id' => $user->id], ['job_title' => $title, 'hired_on' => '2025-03-01']);
            EmployeeContract::firstOrCreate(['user_id' => $user->id, 'starts_on' => '2026-01-01'], [
                'type' => 'full_time', 'salary' => $salary, 'working_hours' => '10 ص – 6 م، 6 أيام', 'created_by' => $admin->id,
            ]);
        }

        foreach ([
            ['supplier', 'شركة المستلزمات (تجريبي)', '01011110001', 'مستلزمات حشو وتخدير'],
            ['technician', 'فني صيانة الكراسي (تجريبي)', '01011110002', 'صيانة كراسي وكمبروسر'],
            ['maintenance', 'فني تكييف (تجريبي)', '01011110003', 'تكييف وكهرباء'],
        ] as [$kind, $name, $phone, $specialty]) {
            Contact::firstOrCreate(['phone' => $phone], ['kind' => $kind, 'name' => $name, 'specialty' => $specialty, 'created_by' => $admin->id]);
        }

        foreach ([
            ['هاني مصطفى', '01066660001', 'facebook', 'new', 'زراعة'],
            ['ياسمين عادل', '01066660002', 'instagram', 'contacted', 'تبييض'],
            ['محمد رضا', '01066660003', 'phone', 'lost', 'تقويم'],
            ['سلمى فتحي', '01066660004', 'whatsapp', 'new', 'حشو عصب'],
        ] as [$name, $phone, $source, $status, $service]) {
            Lead::firstOrCreate(['phone' => $phone], [
                'branch_id' => $mn->id, 'name' => $name, 'source' => $source, 'status' => $status, 'service' => $service,
                'lost_reason' => $status === 'lost' ? 'السعر' : null, 'created_by' => $reception->id,
            ]);
        }
    }
}
