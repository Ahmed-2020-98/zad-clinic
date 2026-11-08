<?php

/*
| Patient messages (M-13). `channel` picks the provider: `log` writes each message to the
| application log (the default until the WhatsApp provider is chosen, spec P6), `whatsapp`
| uses the official WhatsApp Cloud API. Business-initiated WhatsApp messages must use
| templates approved by Meta: map each message kind to its approved name and the order of
| its {{1}}, {{2}}… body parameters in MESSAGING_WHATSAPP_TEMPLATES (JSON) or below.
*/
return [
    'channel' => env('MESSAGING_CHANNEL', 'log'),

    'whatsapp' => [
        'token' => env('WHATSAPP_TOKEN'),
        'phone_number_id' => env('WHATSAPP_PHONE_NUMBER_ID'),
        'api_version' => env('WHATSAPP_API_VERSION', 'v21.0'),
        'language' => env('WHATSAPP_TEMPLATE_LANGUAGE', 'ar'),
        // e.g. {"booking_confirmation": {"name": "zad_booking", "params": ["name","date","time","doctor","branch"]}}
        'templates' => json_decode((string) env('MESSAGING_WHATSAPP_TEMPLATES', '{}'), true) ?: [],
    ],
];
