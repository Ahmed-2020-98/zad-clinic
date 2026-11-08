<?php

namespace App\Services;

use App\Models\ProcedureComponent;
use App\Models\StockBatch;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\TreatmentItem;
use App\Models\Visit;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Stock operations on the movement ledger (M-12, ADR 0006).
 * Outflows take from the oldest batch first (FIFO) so each unit leaves at its purchase cost.
 */
final class Inventory
{
    public function __construct(private readonly int $userId) {}

    public static function onHand(int $storeId, int $itemId): int
    {
        return (int) StockMovement::where('store_id', $storeId)->where('item_id', $itemId)->sum('qty');
    }

    /** Positive balance per batch in a store, oldest first. */
    public static function batchBalances(int $storeId, int $itemId): Collection
    {
        return StockMovement::query()
            ->where('stock_movements.store_id', $storeId)
            ->where('stock_movements.item_id', $itemId)
            ->whereNotNull('batch_id')
            ->join('stock_batches', 'stock_batches.id', '=', 'stock_movements.batch_id')
            ->groupBy('batch_id', 'stock_batches.received_on')
            ->havingRaw('SUM(stock_movements.qty) > 0')
            ->orderBy('stock_batches.received_on')
            ->orderBy('batch_id')
            ->selectRaw('batch_id, SUM(stock_movements.qty) as balance')
            ->get();
    }

    /** New purchase lot into a store at its unit cost. */
    public function receive(Store $store, int $itemId, int $qty, int $unitCost, ?int $purchaseOrderId = null, ?string $expiresOn = null, ?string $notes = null, string $type = 'receipt'): StockBatch
    {
        $batch = StockBatch::create(['item_id' => $itemId, 'unit_cost' => $unitCost, 'received_on' => today(), 'purchase_order_id' => $purchaseOrderId, 'expires_on' => $expiresOn]);
        $this->move($store->id, $itemId, $batch->id, $qty, $type, null, ['notes' => $notes]);
        $this->settleShortage($store, $itemId);

        return $batch;
    }

    /**
     * Takes qty out of a store FIFO. With $allowShortage the missing part is still recorded
     * (batch null, negative stock) so a procedure is never blocked by the store.
     *
     * @return list<array{batch_id:?int, qty:int}>
     */
    public function take(Store $store, int $itemId, int $qty, string $type, ?string $group, array $extra = [], bool $allowShortage = false): array
    {
        $left = $qty;
        $taken = [];
        foreach (self::batchBalances($store->id, $itemId) as $row) {
            if ($left <= 0) {
                break;
            }
            $part = min($left, (int) $row->balance);
            $this->move($store->id, $itemId, $row->batch_id, -$part, $type, $group, $extra);
            $taken[] = ['batch_id' => $row->batch_id, 'qty' => $part];
            $left -= $part;
        }

        if ($left > 0) {
            if (! $allowShortage) {
                throw ValidationException::withMessages(['qty' => __('Not enough stock in :store.', ['store' => $store->name])]);
            }
            $this->move($store->id, $itemId, null, -$left, $type, $group, $extra + ['notes' => __('Shortage')]);
            $taken[] = ['batch_id' => null, 'qty' => $left];
        }

        return $taken;
    }

    /**
     * A shortage (stock used with no batch behind it) is paid back from the first stock that
     * arrives, FIFO, so every unit consumed ends up costed and the valuation stays exact.
     */
    private function settleShortage(Store $store, int $itemId): void
    {
        $deficit = -(int) StockMovement::where('store_id', $store->id)->where('item_id', $itemId)->whereNull('batch_id')->sum('qty');
        if ($deficit <= 0) {
            return;
        }
        $group = (string) Str::uuid();
        foreach (self::batchBalances($store->id, $itemId) as $row) {
            if ($deficit <= 0) {
                break;
            }
            $part = min($deficit, (int) $row->balance);
            $this->move($store->id, $itemId, $row->batch_id, -$part, 'consumption', $group, ['notes' => __('Shortage settled')]);
            $this->move($store->id, $itemId, null, $part, 'consumption', $group, ['notes' => __('Shortage settled')]);
            $deficit -= $part;
        }
    }

    /** Moves stock between stores keeping each batch (and so its cost). */
    public function transfer(Store $from, Store $to, int $itemId, int $qty, ?string $notes = null): void
    {
        DB::transaction(function () use ($from, $to, $itemId, $qty, $notes) {
            $group = (string) Str::uuid();
            foreach ($this->take($from, $itemId, $qty, 'transfer_out', $group, ['notes' => $notes]) as $part) {
                $this->move($to->id, $itemId, $part['batch_id'], $part['qty'], 'transfer_in', $group, ['notes' => $notes]);
            }
            $this->settleShortage($to, $itemId);
        });
    }

    /**
     * Closing a procedure deducts its components from the clinic's consumable store
     * (spec critical path 3). Falls back to the branch sub store when no clinic is known.
     */
    public function consume(TreatmentItem $item): void
    {
        $components = ProcedureComponent::where('procedure_id', $item->procedure_id)->get();
        if ($components->isEmpty()) {
            return;
        }
        $clinicId = $item->visit_id ? Visit::whereKey($item->visit_id)->value('clinic_id') : null;
        $store = ($clinicId ? Store::where('type', 'consumable')->where('clinic_id', $clinicId)->first() : null)
            ?? Store::where('branch_id', $item->branch_id)->where('type', 'sub')->first();
        if (! $store) {
            return;
        }
        $group = (string) Str::uuid();
        foreach ($components as $c) {
            $this->take($store, $c->item_id, $c->qty, 'consumption', $group, ['treatment_item_id' => $item->id], allowShortage: true);
        }
    }

    /** Counted correction: positive adds a lot at a cost, negative removes FIFO. */
    public function adjust(Store $store, int $itemId, int $delta, string $reason, ?int $unitCost = null): void
    {
        if ($delta > 0) {
            if ($unitCost === null) {
                throw ValidationException::withMessages(['unit_cost' => __('Enter the unit cost for added stock.')]);
            }
            $this->receive($store, $itemId, $delta, $unitCost, notes: $reason, type: 'adjustment');

            return;
        }
        $this->take($store, $itemId, -$delta, 'adjustment', (string) Str::uuid(), ['notes' => $reason]);
    }

    /** Quantities needed to bring a store up to its par levels, limited by what its parent holds. */
    public static function refillPlan(Store $store): Collection
    {
        if (! $store->parent_id) {
            return collect();
        }

        return $store->levels()->get()->map(function ($level) use ($store) {
            $have = self::onHand($store->id, $level->item_id);
            $need = $level->par_qty - $have;
            $available = self::onHand($store->parent_id, $level->item_id);

            return ['item_id' => $level->item_id, 'have' => $have, 'par' => $level->par_qty, 'need' => max(0, $need), 'available' => max(0, $available), 'qty' => max(0, min($need, $available))];
        })->filter(fn ($row) => $row['need'] > 0)->values();
    }

    /** Value of stock at batch cost, per item, for stores in the given branches. */
    public static function valuation(array $branchIds): Collection
    {
        return StockMovement::query()
            ->join('stores', 'stores.id', '=', 'stock_movements.store_id')
            ->join('stock_batches', 'stock_batches.id', '=', 'stock_movements.batch_id')
            ->whereIn('stores.branch_id', $branchIds)
            ->groupBy('stock_movements.item_id', 'stock_movements.batch_id', 'stock_batches.unit_cost')
            ->havingRaw('SUM(stock_movements.qty) > 0')
            ->selectRaw('stock_movements.item_id, stock_batches.unit_cost, SUM(stock_movements.qty) as qty')
            ->get()
            ->groupBy('item_id')
            ->map(fn ($rows, $itemId) => [
                'item_id' => (int) $itemId,
                'qty' => (int) $rows->sum('qty'),
                'value' => (int) round($rows->sum(fn ($r) => $r->qty * $r->unit_cost) / \App\Models\InventoryItem::SCALE),
            ])->values();
    }

    private function move(int $storeId, int $itemId, ?int $batchId, int $qty, string $type, ?string $group, array $extra = []): StockMovement
    {
        return StockMovement::create([
            'store_id' => $storeId,
            'item_id' => $itemId,
            'batch_id' => $batchId,
            'qty' => $qty,
            'type' => $type,
            'group' => $group,
            'treatment_item_id' => $extra['treatment_item_id'] ?? null,
            'notes' => $extra['notes'] ?? null,
            'created_by' => $this->userId,
        ]);
    }
}
