<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P5 inventory (M-12, ADR 0006). Stock is never an edited number: it is the sum of immutable
 * movements. Quantities are integers in ten-thousandths of a unit (0.25 syringe = 2500) so
 * fractional use per procedure adds up exactly. Each purchase batch keeps its unit cost.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inventory_items', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->string('unit', 30); // syringe, box, piece, carpule…
            $table->string('category', 50)->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('stores', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained();
            $table->enum('type', ['main', 'sub', 'consumable']);
            $table->foreignId('parent_id')->nullable()->constrained('stores');
            $table->foreignId('clinic_id')->nullable()->constrained();
            $table->string('name');
            $table->timestamps();
            $table->unique(['branch_id', 'type', 'clinic_id']);
        });

        // Per store: refill up to `par`; below `min` triggers refill / reorder.
        Schema::create('store_levels', function (Blueprint $table) {
            $table->id();
            $table->foreignId('store_id')->constrained()->cascadeOnDelete();
            $table->foreignId('item_id')->constrained('inventory_items');
            $table->bigInteger('min_qty')->default(0);
            $table->bigInteger('par_qty')->default(0);
            $table->unique(['store_id', 'item_id']);
        });

        Schema::create('stock_batches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('inventory_items');
            $table->unsignedBigInteger('unit_cost'); // piasters per whole unit
            $table->date('received_on');
            $table->foreignId('purchase_order_id')->nullable();
            $table->date('expires_on')->nullable();
            $table->timestamps();
        });

        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('inventory_items');
            $table->foreignId('store_id')->constrained();
            $table->foreignId('batch_id')->nullable()->constrained('stock_batches'); // null = shortage with no stock behind it
            $table->bigInteger('qty'); // + in, − out, ten-thousandths
            $table->enum('type', ['receipt', 'transfer_in', 'transfer_out', 'consumption', 'adjustment']);
            $table->uuid('group')->nullable(); // ties the two sides of a transfer / one operation
            $table->foreignId('treatment_item_id')->nullable()->constrained();
            $table->string('notes')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamp('created_at')->useCurrent();
            $table->index(['store_id', 'item_id']);
            $table->index(['item_id', 'batch_id']);
        });

        Schema::create('procedure_components', function (Blueprint $table) {
            $table->id();
            $table->foreignId('procedure_id')->constrained()->cascadeOnDelete();
            $table->foreignId('item_id')->constrained('inventory_items');
            $table->bigInteger('qty'); // per procedure, ten-thousandths
            $table->unique(['procedure_id', 'item_id']);
        });

        Schema::create('purchase_orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained();
            $table->string('supplier');
            $table->enum('status', ['draft', 'ordered', 'received', 'cancelled'])->default('draft');
            $table->date('ordered_on')->nullable();
            $table->date('received_on')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
        });

        Schema::create('purchase_order_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('item_id')->constrained('inventory_items');
            $table->bigInteger('qty');
            $table->unsignedBigInteger('unit_cost');
        });
    }

    public function down(): void
    {
        foreach (['purchase_order_lines', 'purchase_orders', 'procedure_components', 'stock_movements', 'stock_batches', 'store_levels', 'stores', 'inventory_items'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
