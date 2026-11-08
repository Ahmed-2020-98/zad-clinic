<?php

namespace App\Http\Controllers;

use App\Messaging\Notifier;
use App\Messaging\PatientMessages;
use Illuminate\Http\Request;

abstract class Controller
{
    /** Patient messages triggered by this request (M-13), attributed to the signed-in user. */
    protected function patientMessages(Request $request): PatientMessages
    {
        return new PatientMessages(app(Notifier::class), $request->user()?->id);
    }
}
