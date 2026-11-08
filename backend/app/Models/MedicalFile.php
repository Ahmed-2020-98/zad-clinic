<?php

namespace App\Models;

use App\Casts\DateOnly;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An uploaded medical document. Never deleted (ADR 0004).
 */
class MedicalFile extends Model
{
    public const TYPES = ['panorama', 'cbct', 'photo_before', 'photo_after', 'stl', 'dicom', 'other'];

    protected $fillable = [
        'patient_id', 'visit_id', 'uploaded_by', 'type', 'title', 'status', 'disk', 'path',
        'original_name', 'mime_type', 'size', 'total_chunks', 'checksum', 'taken_on',
    ];

    protected function casts(): array
    {
        return ['size' => 'integer', 'total_chunks' => 'integer', 'taken_on' => DateOnly::class];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function chunkDirectory(): string
    {
        return "chunks/{$this->id}";
    }
}
