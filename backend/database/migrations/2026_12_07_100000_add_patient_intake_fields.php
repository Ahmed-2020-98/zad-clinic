<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The visitor intake sheet the center fills on the first visit (ملف بيانات الزائر).
 * Yes/no answers are nullable: null means the question was not asked (older files).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->string('occupation', 100)->nullable()->after('gender');
            $table->string('address')->nullable()->after('occupation');
            $table->boolean('has_allergies')->nullable()->after('allergies');
            $table->boolean('takes_medications')->nullable()->after('has_allergies');
            $table->string('current_medications', 500)->nullable()->after('takes_medications');
            $table->boolean('had_surgery')->nullable()->after('current_medications');
            $table->boolean('had_complications')->nullable()->after('had_surgery');
            $table->boolean('has_regular_doctor')->nullable()->after('had_complications');
            $table->string('regular_doctor_name', 150)->nullable()->after('has_regular_doctor');
            $table->string('regular_doctor_phone', 20)->nullable()->after('regular_doctor_name');
            $table->boolean('visited_dentist_before')->nullable()->after('regular_doctor_phone');
            $table->boolean('pregnant_or_nursing')->nullable()->after('visited_dentist_before');
        });
    }

    public function down(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->dropColumn([
                'occupation', 'address', 'has_allergies', 'takes_medications', 'current_medications', 'had_surgery',
                'had_complications', 'has_regular_doctor', 'regular_doctor_name', 'regular_doctor_phone',
                'visited_dentist_before', 'pregnant_or_nursing',
            ]);
        });
    }
};
