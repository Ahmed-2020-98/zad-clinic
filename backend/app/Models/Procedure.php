<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Spatie\Activitylog\Models\Concerns\LogsActivity;
use Spatie\Activitylog\Support\LogOptions;

/** Priced catalogue item (M-04). Price in piasters. */
class Procedure extends Model
{
    use LogsActivity;

    public const CATEGORIES = ['diagnostic', 'preventive', 'restorative', 'endodontic', 'prosthodontic', 'surgery', 'periodontic', 'orthodontic', 'cosmetic', 'pediatric', 'other'];

    public const SCOPES = ['tooth', 'surface', 'arch', 'mouth'];

    protected $fillable = ['name_ar', 'name_en', 'category', 'scope', 'price', 'requires_lab', 'is_implant', 'is_active'];

    protected function casts(): array
    {
        return ['price' => 'integer', 'requires_lab' => 'boolean', 'is_implant' => 'boolean', 'is_active' => 'boolean'];
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()->useLogName('procedures')->logFillable()->logOnlyDirty();
    }
}
