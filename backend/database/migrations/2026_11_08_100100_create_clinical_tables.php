<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('patients', function (Blueprint $table) {
            $table->id();
            $table->string('file_number', 20)->nullable()->unique();
            $table->string('full_name');
            $table->unsignedSmallInteger('birth_year')->nullable();
            $table->enum('gender', ['male', 'female'])->nullable();
            $table->string('phone', 20)->index();
            $table->string('phone_alt', 20)->nullable()->index();
            $table->string('referral_source', 50)->nullable();
            $table->json('chronic_diseases')->nullable();
            $table->json('allergies')->nullable();
            $table->text('medical_notes')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users');
            $table->timestamps();
            $table->index('full_name');
        });

        Schema::create('appointments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained();
            $table->foreignId('clinic_id')->constrained();
            $table->foreignId('doctor_id')->constrained('users');
            $table->foreignId('patient_id')->constrained();
            $table->dateTime('starts_at');
            $table->dateTime('ends_at');
            $table->enum('status', ['booked', 'attended', 'cancelled', 'no_show'])->default('booked');
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users');
            $table->timestamps();
            $table->index(['clinic_id', 'starts_at']);
            $table->index(['doctor_id', 'starts_at']);
        });

        Schema::create('visits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained();
            $table->foreignId('clinic_id')->constrained();
            $table->foreignId('doctor_id')->constrained('users');
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('appointment_id')->nullable()->unique()->constrained();
            $table->enum('status', ['arrived', 'in_progress', 'checked_out', 'completed', 'needs_follow_up'])->default('arrived');
            $table->dateTime('arrived_at');
            $table->dateTime('started_at')->nullable();
            $table->dateTime('checked_out_at')->nullable();
            $table->dateTime('closed_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['branch_id', 'arrived_at']);
        });

        Schema::create('medical_files', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('visit_id')->nullable()->constrained();
            $table->foreignId('uploaded_by')->constrained('users');
            $table->enum('type', ['panorama', 'cbct', 'photo_before', 'photo_after', 'stl', 'dicom', 'other']);
            $table->string('title')->nullable();
            $table->enum('status', ['uploading', 'processing', 'stored', 'failed'])->default('uploading');
            $table->string('disk', 30)->default('medical');
            $table->string('path')->nullable();
            $table->string('original_name');
            $table->string('mime_type', 120)->nullable();
            $table->unsignedBigInteger('size');
            $table->unsignedInteger('total_chunks');
            $table->string('checksum', 64)->nullable();
            $table->date('taken_on')->nullable();
            $table->timestamps();
            $table->index(['patient_id', 'type']);
        });

        Schema::create('drugs', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('form', 50)->nullable();
            $table->string('default_dose')->nullable();
            $table->string('default_frequency')->nullable();
            $table->string('default_duration')->nullable();
            $table->string('default_instructions')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('prescription_templates', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->json('items');
            $table->timestamps();
        });

        Schema::create('prescriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('doctor_id')->constrained('users');
            $table->foreignId('branch_id')->constrained();
            $table->foreignId('visit_id')->nullable()->constrained();
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('prescription_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('prescription_id')->constrained()->cascadeOnDelete();
            $table->foreignId('drug_id')->nullable()->constrained();
            $table->string('drug_name');
            $table->string('dose')->nullable();
            $table->string('frequency')->nullable();
            $table->string('duration')->nullable();
            $table->string('instructions')->nullable();
            $table->unsignedSmallInteger('position')->default(0);
        });

        Schema::create('leads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->nullable()->constrained();
            $table->string('name');
            $table->string('phone', 20);
            $table->string('source', 50)->default('website');
            $table->string('service')->nullable();
            $table->date('preferred_date')->nullable();
            $table->text('message')->nullable();
            $table->enum('status', ['new', 'contacted', 'booked', 'lost'])->default('new');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['leads', 'prescription_items', 'prescriptions', 'prescription_templates', 'drugs', 'medical_files', 'visits', 'appointments', 'patients'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
