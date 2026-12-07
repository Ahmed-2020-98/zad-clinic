<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** M-17: Dentalore ids on the doctors, procedures and bookings brought over, so a rerun adds only what is new. */
return new class extends Migration
{
    private const TABLES = ['users', 'procedures', 'appointments'];

    public function up(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, fn (Blueprint $t) => $t->string('legacy_id', 100)->nullable()->unique()->after('id'));
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, fn (Blueprint $t) => $t->dropColumn('legacy_id'));
        }
    }
};
