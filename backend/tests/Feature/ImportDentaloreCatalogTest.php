<?php

use App\Models\Drug;
use App\Models\InventoryItem;
use App\Models\Lab;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\StoreLevel;
use App\Services\Inventory;

/** Writes the TSV files in the shape they are pulled from Dentalore (made-up values). */
function dentaloreCatalogDir(): string
{
    $dir = sys_get_temp_dir().'/dentalore-catalog-'.uniqid();
    mkdir($dir);
    $files = [
        'labs' => "code\tname\tmobile\taddress\n1\tمعمل الاختبار\t01000000000\tالمنصورة\n2\tLab Two\t01000000001\t",
        'lab-prices' => "code\tname\tcategory\tlab\tdelivery_days\tprice\n1\tpfm\tFixed\tمعمل الاختبار\t3\t400\n2\tretainer\tOrthodontic\tمعمل الاختبار\t4\t800",
        'drugs' => "brand\tstrength\tform\troute\nTestocillin\t500 mg\tTablet\tPO (by mouth)\nTestofen\t75 mg/ 3ml\tAmpoule\tIM (intramuscular)\ntestocillin\t500 mg\tTablet\tPO (by mouth)",
        'inventory-main-stock' => "code\tname\tcategory\tunit\tqty\tqty_loose_units\tpackage_size\tunit_price\ttotal\ttarget_level\treorder_level\tvendor\n"
            ."0002\tAlcohol\tGeneral\tزجاجة\t5\t1\t16\t608\t3078\t20\t19\tالصفا\n"
            ."0003\tGloves\tGeneral\tعلبة\t0\t0\t1\t138\t0\t0\t0\t",
        'inventory-clinic-stock' => "clinic\tcode\tqty\tqty_loose_units\tpackage_size\tunit_price\treorder_level\ttarget_level\n2\t0002\t1\t0\t16\t608\t0\t0.0625",
    ];
    foreach ($files as $name => $body) {
        file_put_contents("{$dir}/{$name}.tsv", $body."\n");
    }

    return $dir;
}

function mnStore(string $type, ?string $clinic = null): Store
{
    return Store::where('branch_id', branch('MN')->id)->where('type', $type)
        ->when($clinic, fn ($q) => $q->whereHas('clinic', fn ($c) => $c->where('name', $clinic)))->firstOrFail();
}

beforeEach(fn () => makeUser('owner', ['MN', 'MS']));

it('checks everything on a dry run and saves nothing', function () {
    $this->artisan('import:dentalore-catalog', ['dir' => dentaloreCatalogDir(), '--dry-run' => true])
        ->expectsOutputToContain('Dry run')
        ->assertSuccessful();

    expect(Lab::count())->toBe(0)->and(Drug::count())->toBe(0)->and(InventoryItem::count())->toBe(0)->and(StockMovement::count())->toBe(0);
});

it('adds the labs with their price list, the drugs, the items and the counted stock', function () {
    $this->artisan('import:dentalore-catalog', ['dir' => dentaloreCatalogDir()])
        ->expectsOutputToContain('main store 3,078.00 EGP, clinic stores 608.00 EGP')
        ->assertSuccessful();

    $lab = Lab::where('name', 'معمل الاختبار')->sole();
    expect($lab->phone)->toBe('01000000000')
        ->and($lab->notes)->toContain('العنوان: المنصورة')->toContain('- pfm: 400 ج (3 أيام)')->toContain('- retainer: 800 ج (4 أيام)')
        ->and(Lab::where('name', 'Lab Two')->sole()->notes)->toBeNull();

    // Same drug twice in Dentalore (different case) is added once; non-oral routes stay visible.
    expect(Drug::orderBy('name')->pluck('form', 'name')->all())->toBe(['Testocillin 500 mg' => 'Tablet', 'Testofen 75 mg/ 3ml' => 'Ampoule (IM)']);

    // 5 bottles and 1 of 16 loose units, at the bottle price.
    $alcohol = InventoryItem::where('name', 'Alcohol')->sole();
    expect($alcohol->unit)->toBe('زجاجة')
        ->and(Inventory::onHand(mnStore('main')->id, $alcohol->id))->toBe(50625)
        ->and(Inventory::onHand(mnStore('consumable', 'عيادة 2')->id, $alcohol->id))->toBe(10000)
        ->and(StockMovement::where('item_id', $alcohol->id)->pluck('type')->unique()->all())->toBe(['adjustment']);

    $level = StoreLevel::where('store_id', mnStore('main')->id)->where('item_id', $alcohol->id)->sole();
    expect($level->min_qty)->toBe(190000)->and($level->par_qty)->toBe(200000);

    // An item with nothing in stock is still added to the catalogue.
    expect(InventoryItem::where('name', 'Gloves')->exists())->toBeTrue()
        ->and(StockMovement::whereHas('item', fn ($q) => $q->where('name', 'Gloves'))->exists())->toBeFalse();
});

it('adds nothing twice when run again', function () {
    $dir = dentaloreCatalogDir();
    $this->artisan('import:dentalore-catalog', ['dir' => $dir])->assertSuccessful();
    $this->artisan('import:dentalore-catalog', ['dir' => $dir])
        ->expectsOutputToContain('main store 0.00 EGP, clinic stores 0.00 EGP')
        ->assertSuccessful();

    expect(Lab::count())->toBe(2)->and(Drug::count())->toBe(2)->and(InventoryItem::count())->toBe(2)
        ->and(StockMovement::count())->toBe(2);
});

it('refuses a folder with a missing file', function () {
    $dir = dentaloreCatalogDir();
    unlink("{$dir}/drugs.tsv");

    $this->artisan('import:dentalore-catalog', ['dir' => $dir])->expectsOutputToContain('Missing')->assertFailed();
});
