<?php

namespace App\Casts;

use Illuminate\Contracts\Database\Eloquent\CastsAttributes;
use Illuminate\Contracts\Database\Eloquent\SerializesCastableAttributes;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * A calendar day (due date, start date…). Stored like Laravel's `date` cast, but sent to the
 * clients as plain "Y-m-d": a midnight in Cairo serialised as UTC would read as the day before.
 */
class DateOnly implements CastsAttributes, SerializesCastableAttributes
{
    public function get(Model $model, string $key, mixed $value, array $attributes): ?Carbon
    {
        return $value === null ? null : Carbon::parse($value)->startOfDay();
    }

    public function set(Model $model, string $key, mixed $value, array $attributes): ?string
    {
        return $value === null || $value === '' ? null : Carbon::parse($value)->startOfDay()->format($model->getDateFormat());
    }

    public function serialize(Model $model, string $key, mixed $value, array $attributes): ?string
    {
        // Laravel may hand over an already-serialised UTC string here: read it back in local time.
        return $value === null ? null : Carbon::parse($value)->setTimezone(config('app.timezone'))->toDateString();
    }
}
