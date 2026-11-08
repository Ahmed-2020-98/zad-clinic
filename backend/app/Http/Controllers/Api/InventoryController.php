<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryItem;
use App\Models\Procedure;
use App\Models\ProcedureComponent;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\StoreLevel;
use App\Services\Inventory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * M-12 inventory. The API speaks decimal quantities (0.25); storage uses ten-thousandths.
 */
class InventoryController extends Controller
{
    public static function toQty(int|float|string $decimal): int
    {
        return (int) round(((float) $decimal) * InventoryItem::SCALE);
    }

    public static function fromQty(int $qty): float
    {
        return $qty / InventoryItem::SCALE;
    }

    public function items()
    {
        return InventoryItem::orderByDesc('is_active')->orderBy('name')->get();
    }

    public function storeItem(Request $request): JsonResponse
    {
        return response()->json(InventoryItem::create($this->itemData($request)), 201);
    }

    public function updateItem(Request $request, InventoryItem $item): InventoryItem
    {
        $item->update($this->itemData($request, $item));

        return $item;
    }

    /** The branch's store tree with each item's balance and levels; low = below min. */
    public function stores(Request $request): array
    {
        $branchId = $request->attributes->get('branch_id');
        $stores = Store::with('clinic:id,name')->inBranch($branchId)->orderByRaw("CASE type WHEN 'main' THEN 0 WHEN 'sub' THEN 1 ELSE 2 END")->orderBy('id')->get();
        $balances = StockMovement::whereIn('store_id', $stores->pluck('id'))->selectRaw('store_id, item_id, SUM(qty) as qty')->groupBy('store_id', 'item_id')->get()->groupBy('store_id');
        $levels = StoreLevel::whereIn('store_id', $stores->pluck('id'))->get()->groupBy('store_id');
        $items = InventoryItem::orderBy('name')->get()->keyBy('id');

        return [
            'items' => $items->values(),
            'stores' => $stores->map(function (Store $store) use ($balances, $levels, $items) {
                $bal = ($balances[$store->id] ?? collect())->pluck('qty', 'item_id');
                $lvl = ($levels[$store->id] ?? collect())->keyBy('item_id');
                $ids = $bal->keys()->merge($lvl->keys())->unique();

                return $store->only(['id', 'type', 'name', 'parent_id', 'clinic_id']) + [
                    'stock' => $ids->map(fn ($id) => [
                        'item_id' => (int) $id,
                        'qty' => self::fromQty((int) ($bal[$id] ?? 0)),
                        'min' => isset($lvl[$id]) ? self::fromQty($lvl[$id]->min_qty) : null,
                        'par' => isset($lvl[$id]) ? self::fromQty($lvl[$id]->par_qty) : null,
                        'low' => isset($lvl[$id]) && (int) ($bal[$id] ?? 0) < $lvl[$id]->min_qty,
                    ])->sortBy(fn ($r) => $items[$r['item_id']]->name ?? '')->values(),
                ];
            })->values(),
        ];
    }

    public function movements(Request $request, Store $store)
    {
        $this->ensureBranch($request, $store);

        return StockMovement::with(['item:id,name,unit', 'creator:id,name', 'batch:id,unit_cost'])
            ->where('store_id', $store->id)
            ->when($request->query('item_id'), fn ($q, $v) => $q->where('item_id', $v))
            ->latest('id')
            ->limit(200)
            ->get()
            ->map(fn ($m) => $m->toArray() + ['quantity' => self::fromQty($m->qty)]);
    }

    /** Direct receipt into the branch's main store (e.g. opening stock or a purchase without an order). */
    public function receive(Request $request): JsonResponse
    {
        $data = $request->validate([
            'item_id' => ['required', 'exists:inventory_items,id'],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'unit_cost' => ['required', 'integer', 'min:0'],
            'expires_on' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $main = Store::inBranch($request->attributes->get('branch_id'))->where('type', 'main')->firstOrFail();
        (new Inventory($request->user()->id))->receive($main, $data['item_id'], self::toQty($data['quantity']), $data['unit_cost'], expiresOn: $data['expires_on'] ?? null, notes: $data['notes'] ?? null);

        return response()->json(['ok' => true], 201);
    }

    /** Pull / refill between stores. Cross-branch transfers go main → main and need inventory.manage. */
    public function transfer(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from_store_id' => ['required', 'exists:stores,id'],
            'to_store_id' => ['required', 'exists:stores,id', 'different:from_store_id'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.item_id' => ['required', 'distinct', 'exists:inventory_items,id'],
            'lines.*.quantity' => ['required', 'numeric', 'gt:0'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $from = Store::findOrFail($data['from_store_id']);
        $to = Store::findOrFail($data['to_store_id']);
        $this->ensureBranch($request, $from);
        if ($from->branch_id !== $to->branch_id) {
            abort_unless($request->user()->can('inventory.manage'), 403);
            abort_unless($from->type === 'main' && $to->type === 'main', 422, __('Transfers between branches go from main store to main store.'));
        }

        DB::transaction(function () use ($request, $from, $to, $data) {
            $inv = new Inventory($request->user()->id);
            foreach ($data['lines'] as $line) {
                $inv->transfer($from, $to, $line['item_id'], self::toQty($line['quantity']), $data['notes'] ?? null);
            }
        });

        return response()->json(['ok' => true], 201);
    }

    /** What a store needs from its parent to reach par levels (consumable ← sub ← main). */
    public function refillPlan(Request $request, Store $store): array
    {
        $this->ensureBranch($request, $store);

        return Inventory::refillPlan($store)->map(fn ($r) => ['item_id' => $r['item_id']] + collect($r)->except('item_id')->map(fn ($v) => self::fromQty($v))->all())->all();
    }

    public function refill(Request $request, Store $store): array
    {
        $this->ensureBranch($request, $store);
        $parent = $store->parent()->firstOrFail();
        DB::transaction(function () use ($request, $store, $parent) {
            $inv = new Inventory($request->user()->id);
            foreach (Inventory::refillPlan($store) as $row) {
                if ($row['qty'] > 0) {
                    $inv->transfer($parent, $store, $row['item_id'], $row['qty'], __('Refill to par level'));
                }
            }
        });

        return $this->refillPlan($request, $store);
    }

    /** Stock count correction with a reason; added stock needs its unit cost. */
    public function adjust(Request $request): JsonResponse
    {
        $data = $request->validate([
            'store_id' => ['required', 'exists:stores,id'],
            'item_id' => ['required', 'exists:inventory_items,id'],
            'quantity' => ['required', 'numeric', 'not_in:0'],
            'unit_cost' => ['nullable', 'integer', 'min:0'],
            'reason' => ['required', 'string', 'min:3', 'max:255'],
        ]);
        $store = Store::findOrFail($data['store_id']);
        $this->ensureBranch($request, $store);
        (new Inventory($request->user()->id))->adjust($store, $data['item_id'], self::toQty($data['quantity']), $data['reason'], $data['unit_cost'] ?? null);

        return response()->json(['ok' => true], 201);
    }

    public function levels(Request $request, Store $store): JsonResponse
    {
        $this->ensureBranch($request, $store);
        $data = $request->validate([
            'levels' => ['present', 'array'],
            'levels.*.item_id' => ['required', 'distinct', 'exists:inventory_items,id'],
            'levels.*.min' => ['required', 'numeric', 'min:0'],
            'levels.*.par' => ['required', 'numeric', 'gte:levels.*.min'],
        ]);
        DB::transaction(function () use ($store, $data) {
            $store->levels()->delete();
            foreach ($data['levels'] as $l) {
                $store->levels()->create(['item_id' => $l['item_id'], 'min_qty' => self::toQty($l['min']), 'par_qty' => self::toQty($l['par'])]);
            }
        });

        return response()->json(['ok' => true]);
    }

    /** Stock value at batch cost for the current branch (or all branches for owner/admin). Zakat basis. */
    public function valuation(Request $request): array
    {
        $branches = $request->boolean('all') ? $request->user()->accessibleBranchIds() : [$request->attributes->get('branch_id')];
        $items = InventoryItem::pluck('name', 'id');
        $rows = Inventory::valuation($branches)->map(fn ($r) => $r + ['name' => $items[$r['item_id']] ?? '', 'quantity' => self::fromQty($r['qty'])]);

        return ['items' => $rows->sortBy('name')->values(), 'total' => $rows->sum('value')];
    }

    public function components(Procedure $procedure)
    {
        return ProcedureComponent::with('item:id,name,unit')->where('procedure_id', $procedure->id)->get()
            ->map(fn ($c) => ['item_id' => $c->item_id, 'item' => $c->item, 'quantity' => self::fromQty($c->qty)]);
    }

    /** "A syringe serves 4 cases" is entered as quantity 0.25 per procedure. */
    public function setComponents(Request $request, Procedure $procedure)
    {
        $data = $request->validate([
            'components' => ['present', 'array'],
            'components.*.item_id' => ['required', 'distinct', 'exists:inventory_items,id'],
            'components.*.quantity' => ['required', 'numeric', 'gt:0', 'max:1000'],
        ]);
        DB::transaction(function () use ($procedure, $data) {
            ProcedureComponent::where('procedure_id', $procedure->id)->delete();
            foreach ($data['components'] as $c) {
                ProcedureComponent::create(['procedure_id' => $procedure->id, 'item_id' => $c['item_id'], 'qty' => self::toQty($c['quantity'])]);
            }
        });
        activity('inventory')->performedOn($procedure)->causedBy($request->user())->withProperties($data)->log('components_updated');

        return $this->components($procedure);
    }

    private function ensureBranch(Request $request, Store $store): void
    {
        if (! $request->user()->canAccessBranch((int) $store->branch_id)) {
            abort(404);
        }
        if ((int) $store->branch_id !== $request->attributes->get('branch_id')) {
            throw ValidationException::withMessages(['store_id' => __('Switch to the store\'s branch first.')]);
        }
    }

    private function itemData(Request $request, ?InventoryItem $item = null): array
    {
        return $request->validate([
            'name' => [$item ? 'sometimes' : 'required', 'string', 'max:255', Rule::unique('inventory_items', 'name')->ignore($item)],
            'unit' => [$item ? 'sometimes' : 'required', 'string', 'max:30'],
            'category' => ['nullable', 'string', 'max:50'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
