<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P3: procedure catalogue, treatment plans (M-04), patient ledger (M-07) and orthodontics (M-05).
 * Money in piasters (ADR 0005).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('procedures', function (Blueprint $table) {
            $table->id();
            $table->string('name_ar');
            $table->string('name_en');
            $table->enum('category', ['diagnostic', 'preventive', 'restorative', 'endodontic', 'prosthodontic', 'surgery', 'periodontic', 'orthodontic', 'cosmetic', 'pediatric', 'other']);
            // tooth = per tooth, surface = per tooth with surfaces, arch = upper/lower, mouth = whole mouth
            $table->enum('scope', ['tooth', 'surface', 'arch', 'mouth'])->default('tooth');
            $table->unsignedBigInteger('price');
            $table->boolean('requires_lab')->default(false);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('treatment_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('branch_id')->constrained();
            $table->foreignId('procedure_id')->constrained();
            $table->unsignedTinyInteger('tooth')->nullable(); // FDI 11–48, 51–85
            $table->string('surfaces', 5)->nullable(); // e.g. "MOD"
            $table->enum('arch', ['upper', 'lower'])->nullable();
            $table->enum('status', ['diagnosed', 'planned', 'completed', 'cancelled'])->default('diagnosed');
            $table->unsignedSmallInteger('position')->default(0);
            $table->unsignedBigInteger('price'); // snapshot of the catalogue price at diagnosis
            $table->text('notes')->nullable();
            $table->foreignId('diagnosed_by')->constrained('users');
            $table->dateTime('diagnosed_at');
            $table->foreignId('performed_by')->nullable()->constrained('users');
            $table->dateTime('performed_at')->nullable();
            $table->foreignId('visit_id')->nullable()->constrained();
            // Pay-before-service exception approved by reception/admin, with a reason (spec).
            $table->foreignId('payment_exception_by')->nullable()->constrained('users');
            $table->dateTime('payment_exception_at')->nullable();
            $table->string('payment_exception_reason')->nullable();
            $table->timestamps();
            $table->index(['patient_id', 'position']);
        });

        Schema::create('ledger_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('branch_id')->constrained();
            $table->enum('type', ['charge', 'payment', 'discount', 'refund']);
            $table->unsignedBigInteger('amount');
            $table->enum('method', ['cash', 'card', 'instapay', 'wallet', 'transfer'])->nullable();
            $table->string('reference')->nullable();
            $table->string('notes')->nullable();
            $table->foreignId('treatment_item_id')->nullable()->constrained();
            $table->foreignId('created_by')->constrained('users');
            // Entries are never edited; a mistake is voided with a reason and stays visible.
            $table->dateTime('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users');
            $table->string('void_reason')->nullable();
            $table->timestamps();
            $table->index(['patient_id', 'created_at']);
            $table->index(['branch_id', 'type', 'created_at']);
        });

        Schema::create('ortho_cases', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('branch_id')->constrained();
            $table->foreignId('doctor_id')->constrained('users');
            $table->enum('appliance', ['fixed_metal', 'fixed_ceramic', 'clear_aligners', 'removable', 'other']);
            $table->enum('status', ['active', 'retention', 'completed', 'discontinued'])->default('active');
            $table->date('started_on');
            $table->date('ended_on')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('ortho_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ortho_case_id')->constrained()->cascadeOnDelete();
            $table->foreignId('visit_id')->nullable()->constrained();
            $table->enum('arch', ['upper', 'lower']);
            $table->unsignedTinyInteger('stage');
            $table->string('wire_size', 20)->nullable();
            $table->enum('wire_material', ['niti', 'ss'])->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('recorded_by')->constrained('users');
            $table->date('recorded_on');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['ortho_records', 'ortho_cases', 'ledger_entries', 'treatment_items', 'procedures'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
