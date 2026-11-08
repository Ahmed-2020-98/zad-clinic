<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PurchaseOrder;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\StoreLevel;
use App\Services\Inventory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** M-12 purchasing: suggested orders from reorder levels, draft → ordered → received into the main store. */
class PurchaseOrderController extends Controller
{
    private const WITH = ['lines.item:id,name,unit', 'creator:id,name'];

    public function index(Request $request)
    {
        return PurchaseOrder::with(self::WITH)->inBranch($request->attributes->get('branch_id'))->latest()->limit(100)->get()
            ->map(fn ($po) => $this->present($po));
    }

    /** Main-store items below their minimum, with the quantity to reach par. */
    public function suggestions(Request $request): array
    {
        $main = Store::inBranch($request->attributes->get('branch_id'))->where('type', 'main')->firstOrFail();

        return StoreLevel::with('item:id,name,unit')->where('store_id', $main->id)->get()
            ->map(fn ($l) => ['level' => $l, 'have' => Inventory::onHand($main->id, $l->item_id)])
            ->filter(fn ($r) => $r['have'] < $r['level']->min_qty)
            ->map(fn ($r) => [
                'item' => $r['level']->item,
                'have' => InventoryController::fromQty($r['have']),
                'min' => InventoryController::fromQty($r['level']->min_qty),
                'quantity' => InventoryController::fromQty($r['level']->par_qty - $r['have']),
                // Last price paid, as a starting point.
                'unit_cost' => (int) (DB::table('stock_batches')->where('item_id', $r['level']->item_id)->latest('id')->value('unit_cost') ?? 0),
            ])->values()->all();
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'supplier' => ['required', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.item_id' => ['required', 'distinct', 'exists:inventory_items,id'],
            'lines.*.quantity' => ['required', 'numeric', 'gt:0'],
            'lines.*.unit_cost' => ['required', 'integer', 'min:0'],
        ]);
        $po = DB::transaction(function () use ($request, $data) {
            $po = PurchaseOrder::create(['branch_id' => $request->attributes->get('branch_id'), 'supplier' => $data['supplier'], 'notes' => $data['notes'] ?? null, 'created_by' => $request->user()->id]);
            foreach ($data['lines'] as $line) {
                $po->lines()->create(['item_id' => $line['item_id'], 'qty' => InventoryController::toQty($line['quantity']), 'unit_cost' => $line['unit_cost']]);
            }

            return $po;
        });

        return response()->json($this->present($po->load(self::WITH)), 201);
    }

    public function order(Request $request, PurchaseOrder $po): array
    {
        $this->ensure($request, $po, 'draft');
        $po->update(['status' => 'ordered', 'ordered_on' => today()]);

        return $this->present($po->load(self::WITH));
    }

    /** Each line becomes a batch at its unit cost in the branch's main store. */
    public function receive(Request $request, PurchaseOrder $po): array
    {
        $this->ensure($request, $po, 'ordered');
        DB::transaction(function () use ($request, $po) {
            $main = Store::inBranch($po->branch_id)->where('type', 'main')->firstOrFail();
            $inv = new Inventory($request->user()->id);
            foreach ($po->lines as $line) {
                $inv->receive($main, $line->item_id, $line->qty, $line->unit_cost, $po->id, notes: __('Purchase order #:id', ['id' => $po->id]));
            }
            $po->update(['status' => 'received', 'received_on' => today()]);
        });

        return $this->present($po->load(self::WITH));
    }

    public function cancel(Request $request, PurchaseOrder $po): array
    {
        abort_unless((int) $po->branch_id === $request->attributes->get('branch_id'), 404);
        abort_unless(in_array($po->status, ['draft', 'ordered'], true), 422, __('This purchase order can no longer be cancelled.'));
        $po->update(['status' => 'cancelled']);

        return $this->present($po->load(self::WITH));
    }

    private function ensure(Request $request, PurchaseOrder $po, string $status): void
    {
        abort_unless((int) $po->branch_id === $request->attributes->get('branch_id'), 404);
        abort_unless($po->status === $status, 422, __('This purchase order is not in the right state.'));
    }

    private function present(PurchaseOrder $po): array
    {
        return $po->toArray() + [
            'total' => (int) round($po->lines->sum(fn ($l) => $l->qty * $l->unit_cost) / 10000),
            'lines' => $po->lines->map(fn ($l) => ['id' => $l->id, 'item' => $l->item, 'quantity' => InventoryController::fromQty($l->qty), 'unit_cost' => $l->unit_cost])->values(),
        ];
    }
}
