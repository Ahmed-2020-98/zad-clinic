<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P6 messages (M-13) and leakage follow-up. Every patient message is a row in `messages`
 * (an outbox and its log at once): scheduled → sent | failed | cancelled | skipped.
 * The provider is a swappable channel; until it is chosen messages go to the log channel.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Overrides of the built-in texts (App\Messaging\Templates::DEFAULTS).
        Schema::create('message_templates', function (Blueprint $table) {
            $table->id();
            $table->string('key', 60)->unique();
            $table->text('body');
            $table->boolean('is_active')->default(true);
            $table->foreignId('updated_by')->nullable()->constrained('users');
            $table->timestamps();
        });

        Schema::create('messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('branch_id')->nullable()->constrained();
            $table->string('kind', 60);
            $table->string('to', 20);
            $table->text('body');
            $table->json('vars')->nullable();
            $table->string('status', 20)->default('scheduled');
            $table->dateTime('send_at');
            $table->dateTime('sent_at')->nullable();
            $table->string('channel', 20)->nullable();
            $table->string('provider_id')->nullable();
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->string('error')->nullable();
            $table->nullableMorphs('subject');
            // One booking confirmation per booking time, one review request per patient, …
            $table->string('dedupe_key')->nullable()->unique();
            $table->foreignId('created_by')->nullable()->constrained('users');
            $table->timestamps();
            $table->index(['status', 'send_at']);
            $table->index(['branch_id', 'created_at']);
        });

        // Reception's call attempts on a leakage alert. The alert itself is computed live and
        // only clears when an appointment is booked or the installment is collected.
        Schema::create('follow_up_calls', function (Blueprint $table) {
            $table->id();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('branch_id')->constrained();
            $table->enum('kind', ['ortho', 'implant', 'installment']);
            $table->enum('outcome', ['no_answer', 'will_book', 'will_pay', 'declined', 'other']);
            $table->string('note', 500)->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
            $table->index(['patient_id', 'kind']);
        });

        Schema::table('patients', function (Blueprint $table) {
            $table->boolean('messages_opt_out')->default(false)->after('notes');
        });

        Schema::table('branches', function (Blueprint $table) {
            $table->string('review_url', 500)->nullable()->after('maps_url');
        });

        // Implant work is tracked for leakage like ortho (spec critical path 4).
        Schema::table('procedures', function (Blueprint $table) {
            $table->boolean('is_implant')->default(false)->after('requires_lab');
        });
    }

    public function down(): void
    {
        Schema::table('procedures', fn (Blueprint $t) => $t->dropColumn('is_implant'));
        Schema::table('branches', fn (Blueprint $t) => $t->dropColumn('review_url'));
        Schema::table('patients', fn (Blueprint $t) => $t->dropColumn('messages_opt_out'));
        Schema::dropIfExists('follow_up_calls');
        Schema::dropIfExists('messages');
        Schema::dropIfExists('message_templates');
    }
};
