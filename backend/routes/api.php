<?php

use App\Http\Controllers\Api\ActivityController;
use App\Http\Controllers\Api\AppointmentController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BillingController;
use App\Http\Controllers\Api\ContactController;
use App\Http\Controllers\Api\DirectoryController;
use App\Http\Controllers\Api\EarningsController;
use App\Http\Controllers\Api\ExpenseController;
use App\Http\Controllers\Api\FollowUpController;
use App\Http\Controllers\Api\InstallmentController;
use App\Http\Controllers\Api\InventoryController;
use App\Http\Controllers\Api\LabController;
use App\Http\Controllers\Api\LeadController;
use App\Http\Controllers\Api\MedicalFileController;
use App\Http\Controllers\Api\MessageController;
use App\Http\Controllers\Api\OrthoController;
use App\Http\Controllers\Api\PatientController;
use App\Http\Controllers\Api\PrescriptionController;
use App\Http\Controllers\Api\ProcedureController;
use App\Http\Controllers\Api\PurchaseOrderController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\ScheduleController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\StaffController;
use App\Http\Controllers\Api\SupportController;
use App\Http\Controllers\Api\SystemController;
use App\Http\Controllers\Api\TaskController;
use App\Http\Controllers\Api\TreatmentController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\VisitController;
use Illuminate\Support\Facades\Route;

// Public website
Route::prefix('public')->middleware('throttle:10,1')->group(function () {
    Route::get('branches', [DirectoryController::class, 'publicBranches']);
    Route::post('booking-requests', [LeadController::class, 'publicStore'])->middleware('throttle:5,1');
});

// Authentication
Route::prefix('auth')->group(function () {
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('two-factor-challenge', [AuthController::class, 'twoFactorChallenge'])->middleware('throttle:10,1');
    Route::middleware(['auth:sanctum', 'active'])->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::post('two-factor/setup', [AuthController::class, 'twoFactorSetup']);
        Route::post('two-factor/confirm', [AuthController::class, 'twoFactorConfirm']);
    });
});

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::get('me', [AuthController::class, 'me']);
    Route::patch('me', [AuthController::class, 'updatePreferences']);
    // P9: errors the dashboard caught on screen; works even before a branch is picked.
    Route::post('client-errors', [SystemController::class, 'clientError'])->middleware('throttle:20,1');

    Route::middleware(['2fa', 'branch'])->group(function () {
        Route::get('doctors', [DirectoryController::class, 'doctors']);

        // M-01 patients (global)
        Route::get('patients', [PatientController::class, 'index'])->middleware('permission:patients.view');
        Route::post('patients', [PatientController::class, 'store'])->middleware('permission:patients.create');
        Route::get('patients/{patient}', [PatientController::class, 'show'])->middleware('permission:patients.view');
        Route::patch('patients/{patient}', [PatientController::class, 'update'])->middleware('permission:patients.update');

        // M-02 appointments and visits (branch)
        Route::get('appointments', [AppointmentController::class, 'index'])->middleware('permission:appointments.view');
        Route::post('appointments', [AppointmentController::class, 'store'])->middleware('permission:appointments.manage');
        Route::patch('appointments/{appointment}', [AppointmentController::class, 'update'])->middleware('permission:appointments.manage');
        Route::post('appointments/{appointment}/check-in', [AppointmentController::class, 'checkIn'])->middleware('permission:visits.manage');
        Route::get('visits', [VisitController::class, 'index'])->middleware('permission:visits.view');
        Route::post('visits', [VisitController::class, 'store'])->middleware('permission:visits.manage');
        Route::patch('visits/{visit}/status', [VisitController::class, 'transition'])->middleware('permission:visits.manage');

        // M-03 medical files (global, never deleted)
        Route::get('patients/{patient}/files', [MedicalFileController::class, 'index'])->middleware('permission:files.view');
        Route::post('patients/{patient}/files', [MedicalFileController::class, 'start'])->middleware('permission:files.upload');
        Route::post('files/{file}/chunks/{index}', [MedicalFileController::class, 'chunk'])->whereNumber('index')->middleware('permission:files.upload');
        Route::post('files/{file}/complete', [MedicalFileController::class, 'complete'])->middleware('permission:files.upload');
        Route::get('files/{file}', [MedicalFileController::class, 'show'])->middleware('permission:files.view');
        Route::get('files/{file}/content', [MedicalFileController::class, 'download'])->middleware('permission:files.view');

        // M-06 prescriptions
        Route::get('patients/{patient}/prescriptions', [PrescriptionController::class, 'index'])->middleware('permission:prescriptions.view');
        Route::post('patients/{patient}/prescriptions', [PrescriptionController::class, 'store'])->middleware('permission:prescriptions.create');
        Route::get('prescriptions/{prescription}', [PrescriptionController::class, 'show'])->middleware('permission:prescriptions.view');
        Route::get('drugs', [PrescriptionController::class, 'drugs'])->middleware('permission:prescriptions.view');
        Route::get('drugs/all', [PrescriptionController::class, 'allDrugs'])->middleware('permission:catalog.manage');
        Route::post('drugs', [PrescriptionController::class, 'storeDrug'])->middleware('permission:catalog.manage');
        Route::patch('drugs/{drug}', [PrescriptionController::class, 'updateDrug'])->middleware('permission:catalog.manage');
        Route::get('prescription-templates', [PrescriptionController::class, 'templates'])->middleware('permission:prescriptions.view');
        Route::post('prescription-templates', [PrescriptionController::class, 'storeTemplate'])->middleware('permission:catalog.manage');
        Route::patch('prescription-templates/{template}', [PrescriptionController::class, 'updateTemplate'])->middleware('permission:catalog.manage');
        Route::delete('prescription-templates/{template}', [PrescriptionController::class, 'destroyTemplate'])->middleware('permission:catalog.manage');

        // M-04 procedure catalogue and treatment plan
        Route::get('procedures', [ProcedureController::class, 'index'])->middleware('permission:treatment.view');
        Route::get('procedures/all', [ProcedureController::class, 'all'])->middleware('permission:procedures.manage');
        Route::post('procedures', [ProcedureController::class, 'store'])->middleware('permission:procedures.manage');
        Route::patch('procedures/{procedure}', [ProcedureController::class, 'update'])->middleware('permission:procedures.manage');
        Route::get('patients/{patient}/treatment', [TreatmentController::class, 'index'])->middleware('permission:treatment.view');
        Route::get('patients/{patient}/treatment/invoice', [TreatmentController::class, 'invoice'])->middleware('permission:treatment.view');
        Route::post('patients/{patient}/treatment', [TreatmentController::class, 'store'])->middleware('permission:treatment.manage');
        Route::post('patients/{patient}/treatment/reorder', [TreatmentController::class, 'reorder'])->middleware('permission:treatment.manage');
        Route::patch('treatment-items/{item}', [TreatmentController::class, 'update'])->middleware('permission:treatment.manage');
        Route::post('treatment-items/{item}/complete', [TreatmentController::class, 'complete'])->middleware('permission:treatment.manage');
        Route::post('treatment-items/{item}/payment-exception', [TreatmentController::class, 'paymentException'])->middleware('permission:billing.override');

        // M-05 orthodontics
        Route::get('patients/{patient}/ortho', [OrthoController::class, 'index'])->middleware('permission:treatment.view');
        Route::post('patients/{patient}/ortho', [OrthoController::class, 'store'])->middleware('permission:ortho.manage');
        Route::patch('ortho-cases/{case}', [OrthoController::class, 'update'])->middleware('permission:ortho.manage');
        Route::post('ortho-cases/{case}/records', [OrthoController::class, 'record'])->middleware('permission:ortho.manage');

        // M-07 accounts and collection
        Route::get('patients/{patient}/ledger', [BillingController::class, 'ledger'])->middleware('permission:billing.view');
        Route::post('patients/{patient}/payments', [BillingController::class, 'payment'])->middleware('permission:billing.collect');
        Route::post('patients/{patient}/discounts', [BillingController::class, 'discount'])->middleware('permission:billing.discount');
        Route::post('patients/{patient}/refunds', [BillingController::class, 'refund'])->middleware('permission:billing.void');
        Route::get('ledger/{entry}', [BillingController::class, 'show'])->middleware('permission:billing.view');
        Route::post('ledger/{entry}/void', [BillingController::class, 'void'])->middleware('permission:billing.void');
        Route::get('cashbox', [BillingController::class, 'cashbox'])->middleware('permission:billing.collect|billing.void');

        // M-08 installments
        Route::get('patients/{patient}/installment-plans', [InstallmentController::class, 'index'])->middleware('permission:billing.view');
        Route::post('patients/{patient}/installment-plans', [InstallmentController::class, 'store'])->middleware('permission:installments.manage');
        Route::post('installments/{installment}/collect', [InstallmentController::class, 'collect'])->middleware('permission:billing.collect');
        Route::post('installment-plans/{plan}/cancel', [InstallmentController::class, 'cancel'])->middleware('permission:installments.manage');
        Route::get('installments/overview', [InstallmentController::class, 'overview'])->middleware('permission:installments.manage');

        // M-09 doctor earnings
        Route::get('earnings', [EarningsController::class, 'index'])->middleware('permission:earnings.view');
        Route::get('earnings/{doctor}', [EarningsController::class, 'show'])->middleware('permission:earnings.view|earnings.own');
        Route::post('earnings/{doctor}/payouts', [EarningsController::class, 'payout'])->middleware('permission:earnings.manage');
        Route::get('doctors/{doctor}/compensations', [EarningsController::class, 'compensations'])->middleware('permission:earnings.manage');
        Route::post('doctors/{doctor}/compensations', [EarningsController::class, 'storeCompensation'])->middleware('permission:earnings.manage');

        // M-10 labs
        Route::get('labs', [LabController::class, 'labs'])->middleware('permission:labs.view');
        Route::post('labs', [LabController::class, 'storeLab'])->middleware('permission:labs.manage');
        Route::patch('labs/{lab}', [LabController::class, 'updateLab'])->middleware('permission:labs.manage');
        Route::put('labs/{lab}/prices', [LabController::class, 'prices'])->middleware('permission:labs.manage');
        Route::get('lab-cases', [LabController::class, 'cases'])->middleware('permission:labs.view');
        Route::post('patients/{patient}/lab-cases', [LabController::class, 'storeCase'])->middleware('permission:labs.manage|treatment.manage');
        Route::patch('lab-cases/{case}', [LabController::class, 'updateCase'])->middleware('permission:labs.manage');

        // M-13 patient messages
        Route::get('messages', [MessageController::class, 'index'])->middleware('permission:messages.view');
        Route::post('messages/{message}/retry', [MessageController::class, 'retry'])->middleware('permission:messages.send');
        Route::post('messages/{message}/cancel', [MessageController::class, 'cancel'])->middleware('permission:messages.send');
        Route::get('patients/{patient}/messages', [MessageController::class, 'patient'])->middleware('permission:messages.view');
        Route::get('message-templates', [MessageController::class, 'templates'])->middleware('permission:messages.templates');
        Route::patch('message-templates/{key}', [MessageController::class, 'updateTemplate'])->middleware('permission:messages.templates');

        // Leakage alerts (spec critical path 4)
        Route::get('follow-ups', [FollowUpController::class, 'index'])->middleware('permission:followups.view');
        Route::get('follow-ups/count', [FollowUpController::class, 'count'])->middleware('permission:followups.view');
        Route::post('follow-ups/calls', [FollowUpController::class, 'call'])->middleware('permission:followups.view');
        Route::post('follow-ups/remind', [FollowUpController::class, 'remind'])->middleware('permission:followups.view|messages.send');

        // M-11 expenses
        Route::get('expenses', [ExpenseController::class, 'index'])->middleware('permission:expenses.manage');
        Route::get('expenses/export', [ExpenseController::class, 'export'])->middleware('permission:expenses.manage');
        Route::post('expenses', [ExpenseController::class, 'store'])->middleware('permission:expenses.manage');
        Route::post('expenses/{expense}/void', [ExpenseController::class, 'void'])->middleware('permission:expenses.manage');

        // M-12 inventory and purchasing
        Route::get('inventory/items', [InventoryController::class, 'items'])->middleware('permission:inventory.view');
        Route::post('inventory/items', [InventoryController::class, 'storeItem'])->middleware('permission:inventory.manage');
        Route::patch('inventory/items/{item}', [InventoryController::class, 'updateItem'])->middleware('permission:inventory.manage');
        Route::get('inventory/stores', [InventoryController::class, 'stores'])->middleware('permission:inventory.view');
        Route::get('inventory/stores/{store}/movements', [InventoryController::class, 'movements'])->middleware('permission:inventory.view');
        Route::get('inventory/stores/{store}/refill', [InventoryController::class, 'refillPlan'])->middleware('permission:inventory.view');
        Route::post('inventory/stores/{store}/refill', [InventoryController::class, 'refill'])->middleware('permission:inventory.move');
        Route::put('inventory/stores/{store}/levels', [InventoryController::class, 'levels'])->middleware('permission:inventory.manage');
        Route::post('inventory/receive', [InventoryController::class, 'receive'])->middleware('permission:inventory.manage');
        Route::post('inventory/transfer', [InventoryController::class, 'transfer'])->middleware('permission:inventory.move');
        Route::post('inventory/adjust', [InventoryController::class, 'adjust'])->middleware('permission:inventory.manage');
        Route::get('inventory/valuation', [InventoryController::class, 'valuation'])->middleware('permission:inventory.manage');
        Route::get('procedures/{procedure}/components', [InventoryController::class, 'components'])->middleware('permission:inventory.view');
        Route::put('procedures/{procedure}/components', [InventoryController::class, 'setComponents'])->middleware('permission:inventory.manage');
        Route::get('purchase-orders', [PurchaseOrderController::class, 'index'])->middleware('permission:inventory.manage');
        Route::get('purchase-orders/suggestions', [PurchaseOrderController::class, 'suggestions'])->middleware('permission:inventory.manage');
        Route::post('purchase-orders', [PurchaseOrderController::class, 'store'])->middleware('permission:inventory.manage');
        Route::post('purchase-orders/{po}/order', [PurchaseOrderController::class, 'order'])->middleware('permission:inventory.manage');
        Route::post('purchase-orders/{po}/receive', [PurchaseOrderController::class, 'receive'])->middleware('permission:inventory.manage');
        Route::post('purchase-orders/{po}/cancel', [PurchaseOrderController::class, 'cancel'])->middleware('permission:inventory.manage');

        // M-02 doctor schedules and free slots
        Route::get('schedules', [ScheduleController::class, 'index'])->middleware('permission:appointments.view');
        Route::post('schedules', [ScheduleController::class, 'store'])->middleware('permission:users.manage');
        Route::patch('schedules/{schedule}', [ScheduleController::class, 'update'])->middleware('permission:users.manage');
        Route::delete('schedules/{schedule}', [ScheduleController::class, 'destroy'])->middleware('permission:users.manage');
        Route::get('availability', [ScheduleController::class, 'availability'])->middleware('permission:appointments.view');

        // M-18 staff, settings and audit trail
        Route::get('users', [UserController::class, 'index'])->middleware('permission:users.manage');
        Route::post('users', [UserController::class, 'store'])->middleware('permission:users.manage');
        Route::patch('users/{user}', [UserController::class, 'update'])->middleware('permission:users.manage');
        Route::post('users/{user}/password', [UserController::class, 'resetPassword'])->middleware('permission:users.manage');
        Route::post('users/{user}/two-factor-reset', [UserController::class, 'resetTwoFactor'])->middleware('permission:users.manage');
        Route::get('settings/roles', [SettingsController::class, 'roles'])->middleware('permission:users.manage|settings.manage');
        Route::put('settings/roles/{role:name}', [SettingsController::class, 'updateRole'])->middleware('permission:settings.manage');
        Route::get('settings/branches', [SettingsController::class, 'branches'])->middleware('permission:settings.manage');
        Route::patch('settings/branches/{branch}', [SettingsController::class, 'updateBranch'])->middleware('permission:settings.manage');
        Route::post('settings/branches/{branch}/clinics', [SettingsController::class, 'storeClinic'])->middleware('permission:settings.manage');
        Route::patch('settings/clinics/{clinic}', [SettingsController::class, 'updateClinic'])->middleware('permission:settings.manage');
        Route::get('activity', [ActivityController::class, 'index'])->middleware('permission:activity.view');
        Route::get('activity/logs', [ActivityController::class, 'logs'])->middleware('permission:activity.view');

        // M-15 leads
        Route::get('leads', [LeadController::class, 'index'])->middleware('permission:leads.view');
        Route::get('leads/report', [LeadController::class, 'report'])->middleware('permission:leads.view');
        Route::post('leads', [LeadController::class, 'store'])->middleware('permission:leads.manage');
        Route::patch('leads/{lead}', [LeadController::class, 'update'])->middleware('permission:leads.manage');
        Route::post('leads/{lead}/convert', [LeadController::class, 'convert'])->middleware('permission:leads.manage');

        // M-15 phone directory
        Route::get('contacts', [ContactController::class, 'index'])->middleware('permission:directory.view');
        Route::post('contacts', [ContactController::class, 'store'])->middleware('permission:directory.manage');
        Route::patch('contacts/{contact}', [ContactController::class, 'update'])->middleware('permission:directory.manage');

        // M-14 tasks
        Route::get('tasks', [TaskController::class, 'index'])->middleware('permission:tasks.view');
        Route::get('tasks/assignees', [TaskController::class, 'assignees'])->middleware('permission:tasks.manage');
        Route::post('tasks', [TaskController::class, 'store'])->middleware('permission:tasks.manage');
        Route::patch('tasks/{task}/status', [TaskController::class, 'transition'])->middleware('permission:tasks.view');
        Route::get('task-templates', [TaskController::class, 'templates'])->middleware('permission:tasks.manage');
        Route::post('task-templates', [TaskController::class, 'storeTemplate'])->middleware('permission:tasks.manage');
        Route::patch('task-templates/{template}', [TaskController::class, 'updateTemplate'])->middleware('permission:tasks.manage');

        // M-16 management reports (profit only with reports.profit)
        Route::get('reports/overview', [ReportController::class, 'overview'])->middleware('permission:reports.view');
        Route::get('reports/export', [ReportController::class, 'export'])->middleware('permission:reports.view');

        // M-14 employee file, contracts and performance
        Route::get('staff', [StaffController::class, 'index'])->middleware('permission:hr.manage');
        Route::get('staff/{user}', [StaffController::class, 'show'])->middleware('permission:hr.manage');
        Route::put('staff/{user}/profile', [StaffController::class, 'updateProfile'])->middleware('permission:hr.manage');
        Route::post('staff/{user}/contracts', [StaffController::class, 'storeContract'])->middleware('permission:hr.manage');
        Route::patch('contracts/{contract}', [StaffController::class, 'endContract'])->middleware('permission:hr.manage');
        Route::get('contracts/{contract}/document', [StaffController::class, 'document'])->middleware('permission:hr.manage');

        // P9 support: anyone reports a problem; the owner and admin answer. System health for them too.
        Route::get('support-tickets', [SupportController::class, 'index']);
        Route::post('support-tickets', [SupportController::class, 'store'])->middleware('throttle:10,1');
        Route::patch('support-tickets/{ticket}', [SupportController::class, 'update'])->middleware('permission:support.manage');
        Route::get('system/health', [SystemController::class, 'health'])->middleware('permission:system.view');
        Route::patch('system/errors/{error}', [SystemController::class, 'resolveError'])->middleware('permission:system.view');
    });
});
