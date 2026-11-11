<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P7: employee file and contracts (M-14), recurring tasks that replace ClickUp (M-14),
 * the rest of the CRM (manual leads, conversion to a patient) and the phone directory (M-15).
 */
return new class extends Migration
{
    public function up(): void
    {
        // The employee file: one per user, beside the login account.
        Schema::create('employee_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('job_title', 100)->nullable();
            $table->string('national_id', 20)->nullable();
            $table->date('birth_date')->nullable();
            $table->date('hired_on')->nullable();
            $table->string('address')->nullable();
            $table->string('emergency_contact')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        // Contracts are history: a new contract ends the previous one instead of editing it.
        Schema::create('employee_contracts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained();
            $table->enum('type', ['full_time', 'part_time', 'contractor', 'trainee']);
            $table->date('starts_on');
            $table->date('ends_on')->nullable();
            $table->unsignedBigInteger('salary')->nullable(); // monthly, piasters (ADR 0005)
            $table->string('working_hours', 100)->nullable();
            $table->text('terms')->nullable();
            $table->string('document_path')->nullable();
            $table->string('document_name')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
            $table->index(['user_id', 'starts_on']);
        });

        // A recurring task: every day, a weekday, or a day of the month.
        Schema::create('task_templates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained();
            $table->string('title');
            $table->text('description')->nullable();
            $table->foreignId('assignee_id')->constrained('users');
            $table->enum('recurrence', ['daily', 'weekly', 'monthly']);
            $table->unsignedTinyInteger('weekday')->nullable(); // 0 = Sunday … 6 = Saturday
            $table->unsignedTinyInteger('month_day')->nullable(); // 1–28
            $table->enum('priority', ['normal', 'high'])->default('normal');
            $table->boolean('is_active')->default(true);
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
        });

        // Spec: received → started → done.
        Schema::create('tasks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained();
            $table->foreignId('task_template_id')->nullable()->constrained();
            $table->string('title');
            $table->text('description')->nullable();
            $table->foreignId('assignee_id')->constrained('users');
            $table->date('due_on');
            $table->enum('priority', ['normal', 'high'])->default('normal');
            $table->enum('status', ['assigned', 'received', 'started', 'done', 'cancelled'])->default('assigned');
            $table->dateTime('received_at')->nullable();
            $table->dateTime('started_at')->nullable();
            $table->dateTime('done_at')->nullable();
            $table->string('note', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users');
            $table->timestamps();
            $table->unique(['task_template_id', 'due_on']); // a recurring task is made once per day
            $table->index(['branch_id', 'due_on']);
            $table->index(['assignee_id', 'status']);
        });

        // Suppliers, technicians, maintenance… shared by both branches.
        Schema::create('contacts', function (Blueprint $table) {
            $table->id();
            $table->enum('kind', ['supplier', 'technician', 'maintenance', 'lab', 'other']);
            $table->string('name');
            $table->string('company')->nullable();
            $table->string('phone', 20);
            $table->string('phone_alt', 20)->nullable();
            $table->string('email')->nullable();
            $table->string('specialty')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
        });

        Schema::table('leads', function (Blueprint $table) {
            $table->foreignId('patient_id')->nullable()->after('status')->constrained();
            $table->string('lost_reason')->nullable()->after('patient_id');
            $table->text('notes')->nullable()->after('lost_reason');
            $table->foreignId('created_by')->nullable()->after('notes')->constrained('users');
            $table->dateTime('contacted_at')->nullable()->after('created_by');
            $table->dateTime('converted_at')->nullable()->after('contacted_at');
            $table->index(['branch_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::table('leads', function (Blueprint $table) {
            $table->dropConstrainedForeignId('patient_id');
            $table->dropConstrainedForeignId('created_by');
            $table->dropIndex(['branch_id', 'status']);
            $table->dropColumn(['lost_reason', 'notes', 'contacted_at', 'converted_at']);
        });
        foreach (['contacts', 'tasks', 'task_templates', 'employee_contracts', 'employee_profiles'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
