<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\StoreMedicalFile;
use App\Models\MedicalFile;
use App\Models\Patient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * M-03: digital medical file. Large files (CBCT, STL) are uploaded in chunks:
 * start → send each chunk → complete. A queued job assembles them onto the `medical` disk.
 * There is deliberately no delete endpoint (ADR 0004).
 */
class MedicalFileController extends Controller
{
    public const CHUNK_BYTES = 4 * 1024 * 1024;

    public const MAX_BYTES = 2 * 1024 * 1024 * 1024;

    public function index(Request $request, Patient $patient)
    {
        return $patient->files()
            ->where('status', 'stored')
            ->when($request->query('type'), fn ($q, $v) => $q->where('type', $v))
            ->with('uploader:id,name')
            ->latest('id')
            ->get();
    }

    public function start(Request $request, Patient $patient): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(MedicalFile::TYPES)],
            'title' => ['nullable', 'string', 'max:255'],
            'original_name' => ['required', 'string', 'max:255'],
            'mime_type' => ['nullable', 'string', 'max:120'],
            'size' => ['required', 'integer', 'min:1', 'max:'.self::MAX_BYTES],
            'taken_on' => ['nullable', 'date'],
            'visit_id' => ['nullable', Rule::exists('visits', 'id')->where('patient_id', $patient->id)],
        ]);

        $file = $patient->files()->create($data + [
            'uploaded_by' => $request->user()->id,
            'status' => 'uploading',
            'total_chunks' => (int) ceil($data['size'] / self::CHUNK_BYTES),
        ]);

        return response()->json(['file' => $file, 'chunk_size' => self::CHUNK_BYTES], 201);
    }

    public function chunk(Request $request, MedicalFile $file, int $index): JsonResponse
    {
        abort_unless($file->status === 'uploading', 409, __('This upload is already finished.'));
        abort_unless($index >= 0 && $index < $file->total_chunks, 422, __('Invalid chunk number.'));
        $request->validate(['chunk' => ['required', 'file', 'max:'.(self::CHUNK_BYTES / 1024 + 64)]]);

        $request->file('chunk')->storeAs($file->chunkDirectory(), (string) $index, 'local');

        return response()->json(['received' => $index]);
    }

    public function complete(MedicalFile $file): JsonResponse
    {
        abort_unless($file->status === 'uploading', 409, __('This upload is already finished.'));

        $missing = collect(range(0, $file->total_chunks - 1))
            ->reject(fn ($i) => Storage::disk('local')->exists($file->chunkDirectory()."/{$i}"))
            ->values();

        if ($missing->isNotEmpty()) {
            return response()->json(['message' => __('Some chunks are missing.'), 'missing' => $missing], 422);
        }

        $file->update(['status' => 'processing']);
        StoreMedicalFile::dispatch($file->id);

        return response()->json(['file' => $file->fresh()]);
    }

    public function show(MedicalFile $file): MedicalFile
    {
        return $file->load('uploader:id,name');
    }

    /** Streams the file through the API so access is always permission-checked. */
    public function download(Request $request, MedicalFile $file): StreamedResponse
    {
        abort_unless($file->status === 'stored', 404);
        $disposition = $request->boolean('download') ? 'attachment' : 'inline';

        return Storage::disk($file->disk)->response($file->path, $file->original_name, [
            'Content-Type' => $file->mime_type ?: 'application/octet-stream',
            'Cache-Control' => 'private, max-age=3600',
        ], $disposition);
    }
}
