<?php

use App\Http\Controllers\Api\ActivityController;
use App\Http\Controllers\Api\AppointmentController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DirectoryController;
use App\Http\Controllers\Api\LeadController;
use App\Http\Controllers\Api\MedicalFileController;
use App\Http\Controllers\Api\PatientController;
use App\Http\Controllers\Api\PrescriptionController;
use App\Http\Controllers\Api\ScheduleController;
use App\Http\Controllers\Api\SettingsController;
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
    Route::middleware('auth:sanctum')->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::post('two-factor/setup', [AuthController::class, 'twoFactorSetup']);
        Route::post('two-factor/confirm', [AuthController::class, 'twoFactorConfirm']);
    });
});

Route::middleware('auth:sanctum')->group(function () {
    Route::get('me', [AuthController::class, 'me']);
    Route::patch('me', [AuthController::class, 'updatePreferences']);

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
        Route::patch('leads/{lead}', [LeadController::class, 'update'])->middleware('permission:leads.manage');
    });
});
