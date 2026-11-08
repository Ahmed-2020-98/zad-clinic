<?php

namespace App\Jobs;

use App\Models\MedicalFile;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/** Joins uploaded chunks and writes the result to the `medical` disk (Drive in production). */
class StoreMedicalFile implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public int $timeout = 1800;

    public function __construct(public int $fileId) {}

    public function handle(): void
    {
        $file = MedicalFile::findOrFail($this->fileId);
        $local = Storage::disk('local');
        $assembled = tmpfile();
        $hash = hash_init('sha256');

        for ($i = 0; $i < $file->total_chunks; $i++) {
            $in = $local->readStream($file->chunkDirectory()."/{$i}");
            while (! feof($in)) {
                $buffer = fread($in, 1024 * 1024);
                hash_update($hash, $buffer);
                fwrite($assembled, $buffer);
            }
            fclose($in);
        }
        rewind($assembled);

        $extension = pathinfo($file->original_name, PATHINFO_EXTENSION);
        $path = sprintf('patients/%d/%d-%s%s', $file->patient_id, $file->id, $file->type, $extension ? '.'.Str::lower($extension) : '');

        Storage::disk($file->disk)->writeStream($path, $assembled);
        fclose($assembled);

        $file->update(['status' => 'stored', 'path' => $path, 'checksum' => hash_final($hash)]);
        $local->deleteDirectory($file->chunkDirectory());

        activity('medical_files')->performedOn($file)->causedBy($file->uploader)->log('stored');
    }

    public function failed(?Throwable $e): void
    {
        MedicalFile::whereKey($this->fileId)->update(['status' => 'failed']);
    }
}
