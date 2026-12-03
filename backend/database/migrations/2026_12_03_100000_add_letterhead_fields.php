<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The printed letterhead: a doctor's titles under the name, and each branch's WhatsApp number. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->text('credentials')->nullable()->after('name'));
        Schema::table('branches', fn (Blueprint $table) => $table->string('whatsapp', 20)->nullable()->after('phone'));
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('credentials'));
        Schema::table('branches', fn (Blueprint $table) => $table->dropColumn('whatsapp'));
    }
};
