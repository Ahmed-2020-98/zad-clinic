<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P8 (M-17): rows brought over from Dentalore keep their old id, so the import can run again
 * without duplicating anything, and the old file number, which staff still know patients by.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->string('legacy_id', 64)->nullable()->unique()->after('id');
            $table->string('legacy_file_number', 64)->nullable()->index()->after('file_number');
        });

        Schema::table('ledger_entries', function (Blueprint $table) {
            $table->string('legacy_id', 64)->nullable()->unique()->after('id');
        });
    }

    public function down(): void
    {
        Schema::table('ledger_entries', fn (Blueprint $t) => $t->dropColumn('legacy_id'));
        Schema::table('patients', fn (Blueprint $t) => $t->dropColumn(['legacy_id', 'legacy_file_number']));
    }
};
