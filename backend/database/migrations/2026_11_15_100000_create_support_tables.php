<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** P9: problem reports from staff, and errors captured from the API and the dashboard. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('support_tickets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained();
            $table->foreignId('branch_id')->nullable()->constrained();
            $table->string('kind', 20)->default('problem');
            $table->string('page')->nullable();
            $table->text('message');
            $table->string('status', 20)->default('open');
            $table->text('reply')->nullable();
            $table->foreignId('replied_by')->nullable()->constrained('users');
            $table->timestamp('resolved_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });

        Schema::create('error_reports', function (Blueprint $table) {
            $table->id();
            $table->string('source', 20); // api | dashboard
            $table->string('fingerprint', 64)->index();
            $table->string('type');
            $table->text('message');
            $table->string('location', 500)->nullable();
            $table->string('url', 500)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedInteger('count')->default(1);
            $table->timestamp('first_seen_at');
            $table->timestamp('last_seen_at');
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('error_reports');
        Schema::dropIfExists('support_tickets');
    }
};
