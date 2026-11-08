<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DoctorPieceRate extends Model
{
    public $timestamps = false;

    protected $fillable = ['doctor_compensation_id', 'procedure_id', 'amount'];

    protected function casts(): array
    {
        return ['amount' => 'integer'];
    }
}
