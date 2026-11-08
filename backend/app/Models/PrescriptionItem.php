<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PrescriptionItem extends Model
{
    public $timestamps = false;

    protected $fillable = ['prescription_id', 'drug_id', 'drug_name', 'dose', 'frequency', 'duration', 'instructions', 'position'];
}
