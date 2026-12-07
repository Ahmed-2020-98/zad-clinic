<?php

use App\Models\Patient;

it('registers a patient from the visitor intake sheet', function () {
    $reception = makeUser('reception');

    $id = actingInBranch($reception)->postJson('/api/patients', [
        'full_name' => 'محمد أحمد علي حسن',
        'age' => 19,
        'phone' => '01011112222',
        'phone_alt' => '01211112222',
        'occupation' => 'طالب',
        'address' => 'منية النصر',
        'referral_source' => 'outdoor_ads',
        'chronic_diseases' => ['السكري'],
        'has_allergies' => true,
        'allergies' => ['بنج'],
        'takes_medications' => true,
        'current_medications' => 'ميتفورمين',
        'had_surgery' => false,
        'had_complications' => false,
        'has_regular_doctor' => true,
        'regular_doctor_name' => 'د. سامي',
        'regular_doctor_phone' => '01099990000',
        'visited_dentist_before' => true,
    ])->assertCreated()->assertJsonPath('age', 19)->json('id');

    $patient = Patient::find($id);
    expect($patient->birth_year)->toBe(now()->year - 19)
        ->and($patient->has_allergies)->toBeTrue()
        ->and($patient->allergies)->toBe(['بنج'])
        ->and($patient->had_surgery)->toBeFalse()
        ->and($patient->pregnant_or_nursing)->toBeNull();
});

it('requires a four-part name and two different mobile numbers', function () {
    $reception = makeUser('reception');

    actingInBranch($reception)->postJson('/api/patients', ['full_name' => 'محمد أحمد علي', 'phone' => '01011112222'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['full_name', 'phone_alt']);

    actingInBranch($reception)->postJson('/api/patients', ['full_name' => 'محمد أحمد علي حسن', 'phone' => '01011112222', 'phone_alt' => '01011112222'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['phone_alt'])
        ->assertJsonMissingValidationErrors(['full_name']);
});

it('clears the allergy list when the answer is no', function () {
    $patient = makePatient(['full_name' => 'اسم قديم ثلاثي', 'allergies' => ['بنسلين']]);

    // An older three-part name is kept as long as it is not changed.
    actingInBranch(makeUser('reception'))->patchJson("/api/patients/{$patient->id}", [
        'full_name' => 'اسم قديم ثلاثي',
        'has_allergies' => false,
        'allergies' => ['بنسلين'],
    ])->assertOk();

    expect($patient->fresh()->allergies)->toBe([]);
});
