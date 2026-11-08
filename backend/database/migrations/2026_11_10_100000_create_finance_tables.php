<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P4 finance: labs (M-10), expenses (M-11), installments (M-08), doctor earnings (M-09).
 * Money in piasters, percentages in basis points (ADR 0005).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('labs', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->string('phone', 20)->nullable();
            $table->string('contact_person')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('lab_prices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lab_id')->constrained()->cascadeOnDelete();
            $table->foreignId('procedure_id')->constrained();
            $table->unsignedBigInteger('price');
            $table->unique(['lab_id', 'procedure_id']);
        });

        Schema::create('lab_cases', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('branch_id')->constrained();
            $table->foreignId('lab_id')->constrained();
            $table->foreignId('treatment_item_id')->nullable()->constrained();
            $table->foreignId('doctor_id')->constrained('users');
            $table->string('description');
            $table->string('shade', 20)->nullable();
            $table->unsignedBigInteger('cost');
            $table->enum('status', ['sent', 'received', 'delivered', 'cancelled'])->default('sent');
            $table->date('sent_on');
            $table->date('due_on')->nullable();
            $table->date('received_on')->nullable();
            $table->date('delivered_on')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
            $table->index(['branch_id', 'status']);
        });

        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained();
            $table->enum('category', ['rent', 'utilities', 'suppliers', 'marketing', 'salaries', 'maintenance', 'payables', 'other']);
            $table->unsignedBigInteger('amount');
            $table->date('spent_on');
            $table->string('payee')->nullable();
            $table->enum('method', ['cash', 'card', 'instapay', 'wallet', 'transfer'])->default('cash');
            $table->string('reference')->nullable();
            $table->string('notes')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->dateTime('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users');
            $table->string('void_reason')->nullable();
            $table->timestamps();
            $table->index(['branch_id', 'spent_on']);
        });

        Schema::create('installment_plans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('branch_id')->constrained();
            $table->unsignedBigInteger('total');
            $table->enum('status', ['active', 'completed', 'cancelled'])->default('active');
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
        });

        Schema::create('installments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('installment_plan_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('number');
            $table->date('due_on');
            $table->unsignedBigInteger('amount');
            $table->foreignId('ledger_entry_id')->nullable()->constrained();
            $table->dateTime('paid_at')->nullable();
            $table->timestamps();
            $table->index(['due_on', 'paid_at']);
        });

        Schema::create('installment_plan_items', function (Blueprint $table) {
            $table->foreignId('installment_plan_id')->constrained()->cascadeOnDelete();
            $table->foreignId('treatment_item_id')->constrained();
            $table->primary(['installment_plan_id', 'treatment_item_id']);
        });

        Schema::create('doctor_compensations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->enum('scheme', ['percentage', 'salary_target', 'salary', 'per_piece']);
            $table->unsignedInteger('percentage')->nullable(); // basis points of the net (percentage scheme)
            $table->unsignedBigInteger('salary')->nullable(); // monthly
            $table->unsignedBigInteger('target')->nullable(); // monthly net revenue target
            $table->unsignedInteger('bonus_percentage')->nullable(); // basis points of net above target
            $table->date('effective_from');
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
            $table->unique(['user_id', 'effective_from']);
        });

        Schema::create('doctor_piece_rates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('doctor_compensation_id')->constrained()->cascadeOnDelete();
            $table->foreignId('procedure_id')->constrained();
            $table->unsignedBigInteger('amount');
            $table->unique(['doctor_compensation_id', 'procedure_id']);
        });

        Schema::create('doctor_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained();
            $table->char('month', 7); // YYYY-MM
            $table->unsignedBigInteger('amount');
            $table->enum('method', ['cash', 'card', 'instapay', 'wallet', 'transfer'])->default('cash');
            $table->string('notes')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
            $table->index(['user_id', 'month']);
        });
    }

    public function down(): void
    {
        foreach (['doctor_payouts', 'doctor_piece_rates', 'doctor_compensations', 'installment_plan_items', 'installments', 'installment_plans', 'expenses', 'lab_cases', 'lab_prices', 'labs'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
