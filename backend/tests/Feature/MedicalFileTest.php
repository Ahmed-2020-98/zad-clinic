<?php

use App\Http\Controllers\Api\MedicalFileController;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('local');
    Storage::fake('medical');
});

it('uploads an STL file in chunks and serves it back (P2 acceptance)', function () {
    $assistant = makeUser('assistant', ['MN']);
    $patient = makePatient();
    $content = "solid tooth\n".str_repeat('facet normal 0 0 1 ', 1000)."\nendsolid tooth\n";

    $start = actingInBranch($assistant)->postJson("/api/patients/{$patient->id}/files", [
        'type' => 'stl',
        'original_name' => 'upper-arch.STL',
        'mime_type' => 'model/stl',
        'size' => strlen($content),
    ])->assertCreated()->assertJsonPath('file.total_chunks', 1)->json('file');

    actingInBranch($assistant)->post("/api/files/{$start['id']}/chunks/0", [
        'chunk' => UploadedFile::fake()->createWithContent('blob', $content),
    ])->assertOk();

    actingInBranch($assistant)->postJson("/api/files/{$start['id']}/complete")->assertOk();

    $file = actingInBranch($assistant)->getJson("/api/files/{$start['id']}")
        ->assertJsonPath('status', 'stored')
        ->json();
    expect($file['path'])->toBe("patients/{$patient->id}/{$start['id']}-stl.stl")
        ->and($file['checksum'])->toBe(hash('sha256', $content));
    Storage::disk('medical')->assertExists($file['path']);
    Storage::disk('local')->assertMissing("chunks/{$start['id']}");

    $response = actingInBranch($assistant)->get("/api/files/{$start['id']}/content")->assertOk();
    expect($response->streamedContent())->toBe($content);

    actingInBranch($assistant)->getJson("/api/patients/{$patient->id}/files")->assertJsonCount(1);
});

it('refuses to complete an upload with missing chunks', function () {
    $assistant = makeUser('assistant', ['MN']);
    $file = actingInBranch($assistant)->postJson('/api/patients/'.makePatient()->id.'/files', [
        'type' => 'cbct', 'original_name' => 'scan.zip', 'size' => MedicalFileController::CHUNK_BYTES * 2 + 10,
    ])->assertJsonPath('file.total_chunks', 3)->json('file');

    actingInBranch($assistant)->post("/api/files/{$file['id']}/chunks/1", ['chunk' => UploadedFile::fake()->create('blob', 10)])->assertOk();

    actingInBranch($assistant)->postJson("/api/files/{$file['id']}/complete")
        ->assertUnprocessable()
        ->assertJsonPath('missing', [0, 2]);
});

it('has no way to delete a medical file', function () {
    $owner = makeUser('owner', []);
    $owner->forceFill(['two_factor_secret' => 'x', 'two_factor_confirmed_at' => now()])->save();

    actingInBranch($owner)->deleteJson('/api/files/1')->assertMethodNotAllowed();
});
