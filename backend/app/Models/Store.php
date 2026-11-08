<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Store tree per branch (ADR 0006): main → sub → one consumable store per clinic. */
class Store extends Model
{
    use BelongsToBranch;

    protected $fillable = ['branch_id', 'type', 'parent_id', 'clinic_id', 'name'];

    public function parent(): BelongsTo
    {
        return $this->belongsTo(Store::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(Store::class, 'parent_id');
    }

    public function clinic(): BelongsTo
    {
        return $this->belongsTo(Clinic::class);
    }

    public function levels(): HasMany
    {
        return $this->hasMany(StoreLevel::class);
    }

    /** Creates the main / sub / consumable-per-clinic stores of a branch if missing. */
    public static function ensureForBranch(Branch $branch): void
    {
        $main = self::firstOrCreate(['branch_id' => $branch->id, 'type' => 'main', 'clinic_id' => null], ['name' => 'المخزن الرئيسي']);
        $sub = self::firstOrCreate(['branch_id' => $branch->id, 'type' => 'sub', 'clinic_id' => null], ['name' => 'المخزن الفرعي', 'parent_id' => $main->id]);
        foreach ($branch->clinics()->get() as $clinic) {
            self::firstOrCreate(['branch_id' => $branch->id, 'type' => 'consumable', 'clinic_id' => $clinic->id], ['name' => "مستهلك {$clinic->name}", 'parent_id' => $sub->id]);
        }
    }
}
