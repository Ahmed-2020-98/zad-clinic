<?php

namespace App\Console\Commands;

use App\Models\Branch;
use App\Models\Drug;
use App\Models\InventoryItem;
use App\Models\Lab;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\StoreLevel;
use App\Models\User;
use App\Services\Inventory;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Adds what the center keeps in Dentalore besides patients: labs (with their price list), drugs,
 * stock items and the current count of the main store and each clinic, all in Mit Ghamr (MN),
 * Dentalore's only branch. The files are pulled read-only from Dentalore's screens (docs/dentalore.md).
 *
 *   php artisan import:dentalore-catalog storage/app/imports/dentalore/raw/2026-12-10 --dry-run
 *
 * Safe to run again: labs, drugs and items are matched by name, and a store's stock is only added
 * for an item that has no movements in that store yet.
 */
class ImportDentaloreCatalog extends Command
{
    protected $signature = 'import:dentalore-catalog {dir : folder with labs, lab-prices, drugs, inventory-main-stock and inventory-clinic-stock TSV files} {--dry-run : report what would be added, then roll back}';

    protected $description = "Add Dentalore's labs, drugs, stock items and current stock";

    private const FILES = ['labs', 'lab-prices', 'drugs', 'inventory-main-stock', 'inventory-clinic-stock'];

    public function handle(): int
    {
        $dir = rtrim((string) $this->argument('dir'), '/');
        foreach (self::FILES as $file) {
            if (! is_file("{$dir}/{$file}.tsv")) {
                $this->error("Missing {$dir}/{$file}.tsv");

                return self::FAILURE;
            }
        }

        $branch = Branch::where('code', 'MN')->firstOrFail();
        $main = Store::where('branch_id', $branch->id)->where('type', 'main')->firstOrFail();
        // Dentalore's "Clinic 1…4" are the clinic stores of the same number here ("عيادة 1"…).
        $clinicStores = Store::with('clinic')->where('branch_id', $branch->id)->where('type', 'consumable')->get()
            ->keyBy(fn (Store $s) => (int) preg_replace('/\D+/', '', (string) $s->clinic?->name));
        $owner = User::role('owner')->orderBy('id')->firstOrFail();
        $inventory = new Inventory($owner->id);

        $counts = array_fill_keys(['labs', 'drugs', 'items', 'stock_lines', 'levels'], ['added' => 0, 'existing' => 0]);
        $value = ['main' => 0, 'clinics' => 0];

        DB::beginTransaction();
        try {
            $this->labs($dir, $counts);
            $this->drugs($dir, $counts);

            $items = [];
            foreach ($this->rows("{$dir}/inventory-main-stock.tsv") as $r) {
                $item = InventoryItem::where('name', $r['name'])->first();
                $counts['items'][$item ? 'existing' : 'added']++;
                $item ??= InventoryItem::create(['name' => $r['name'], 'unit' => $r['unit'] ?: 'قطعة', 'category' => $r['category'] ?: null]);
                $items[$r['code']] = $item;
                $value['main'] += $this->stock($inventory, $main, $item, $r, $counts);
            }
            foreach ($this->rows("{$dir}/inventory-clinic-stock.tsv") as $r) {
                $item = $items[$r['code']] ?? throw new \RuntimeException("Clinic stock row for unknown item code {$r['code']}");
                $store = $clinicStores[(int) $r['clinic']] ?? throw new \RuntimeException("No clinic store numbered {$r['clinic']} in MN");
                $value['clinics'] += $this->stock($inventory, $store, $item, $r, $counts);
            }

            $this->option('dry-run') ? DB::rollBack() : DB::commit();
        } catch (Throwable $e) {
            DB::rollBack();
            throw $e;
        }

        $this->table(['What', 'Added', 'Already there'], collect($counts)->map(fn ($c, $k) => [$k, $c['added'], $c['existing']])->values());
        $egp = fn (int $piasters) => number_format($piasters / 100, 2);
        $this->line("Stock value added: main store {$egp($value['main'])} EGP, clinic stores {$egp($value['clinics'])} EGP.");
        $this->info($this->option('dry-run') ? 'Dry run — nothing was saved.' : 'Saved.');

        return self::SUCCESS;
    }

    /** @param array<string, array{added:int, existing:int}> $counts */
    private function labs(string $dir, array &$counts): void
    {
        $prices = collect($this->rows("{$dir}/lab-prices.tsv"))->groupBy('lab');
        foreach ($this->rows("{$dir}/labs.tsv") as $r) {
            if (Lab::where('name', $r['name'])->exists()) {
                $counts['labs']['existing']++;

                continue;
            }
            // Lab prices here are per procedure of this center; Dentalore's are per lab job (pfm,
            // retainer…), so they are kept as the lab's price list in its notes.
            $list = ($prices[$r['name']] ?? collect())->map(fn ($p) => "- {$p['name']}: {$p['price']} ج".($p['delivery_days'] ? " ({$p['delivery_days']} أيام)" : ''));
            $notes = trim(($r['address'] ? "العنوان: {$r['address']}\n" : '').($list->isNotEmpty() ? "أسعار المعمل من Dentalore (ديسمبر 2026):\n".$list->implode("\n") : ''));
            Lab::create(['name' => $r['name'], 'phone' => $r['mobile'] ?: null, 'notes' => $notes ?: null]);
            $counts['labs']['added']++;
        }
    }

    /** @param array<string, array{added:int, existing:int}> $counts */
    private function drugs(string $dir, array &$counts): void
    {
        foreach ($this->rows("{$dir}/drugs.tsv") as $r) {
            $name = preg_replace('/\s+/', ' ', trim("{$r['brand']} {$r['strength']}"));
            if (Drug::whereRaw('LOWER(name) = ?', [mb_strtolower($name)])->exists()) {
                $counts['drugs']['existing']++;

                continue;
            }
            $route = trim((string) strtok($r['route'], ' '));
            $form = $r['form'].($route && $route !== 'PO' ? " ({$route})" : '');
            Drug::create(['name' => $name, 'form' => $form ?: null]);
            $counts['drugs']['added']++;
        }
    }

    /**
     * Dentalore counts whole packages plus loose units of a package; here the package is the unit
     * and quantities are in ten-thousandths. Returns the value added, in piasters.
     *
     * @param  array<string, string>  $r
     * @param  array<string, array{added:int, existing:int}>  $counts
     */
    private function stock(Inventory $inventory, Store $store, InventoryItem $item, array $r, array &$counts): int
    {
        $scale = InventoryItem::SCALE;
        $size = max(1.0, (float) $r['package_size']);
        $qty = (int) round(((float) $r['qty'] + (float) $r['qty_loose_units'] / $size) * $scale);
        $unitCost = (int) round((float) $r['unit_price'] * 100);

        $min = (int) round((float) $r['reorder_level'] * $scale);
        $par = (int) round((float) $r['target_level'] * $scale);
        if ($min > 0 || $par > 0) {
            $level = StoreLevel::firstOrNew(['store_id' => $store->id, 'item_id' => $item->id]);
            $counts['levels'][$level->exists ? 'existing' : 'added']++;
            if (! $level->exists) {
                $level->fill(['min_qty' => $min, 'par_qty' => max($par, $min)])->save();
            }
        }

        if ($qty <= 0) {
            return 0;
        }
        if (StockMovement::where('store_id', $store->id)->where('item_id', $item->id)->exists()) {
            $counts['stock_lines']['existing']++;

            return 0;
        }
        $inventory->adjust($store, $item->id, $qty, 'رصيد افتتاحي من جرد Dentalore', $unitCost);
        $counts['stock_lines']['added']++;

        return intdiv($qty * $unitCost, $scale);
    }

    /** @return list<array<string, string>> */
    private function rows(string $path): array
    {
        $lines = array_values(array_filter(preg_split('/\R/u', (string) file_get_contents($path)), fn ($l) => trim($l) !== ''));
        $head = array_map('trim', explode("\t", array_shift($lines)));

        return array_map(function ($line) use ($head) {
            $cells = array_map('trim', explode("\t", $line));

            return array_combine($head, array_pad(array_slice($cells, 0, count($head)), count($head), ''));
        }, $lines);
    }
}
