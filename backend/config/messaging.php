<?php

/*
| Patient messages (M-13). `channel` picks the provider: `log` writes each message to the
| application log (the default, and what tests and local runs use), `wawp` sends the rendered
| text through Wawp from a number linked by QR (ADR 0009), and `whatsapp` uses the official
| WhatsApp Cloud API. On the Cloud API business-initiated messages must use templates
| approved by Meta: map each message kind to its approved name and the order of its
| {{1}}, {{2}}… body parameters in MESSAGING_WHATSAPP_TEMPLATES (JSON) or below.
*/
return [
    'channel' => env('MESSAGING_CHANNEL', 'log'),

    'wawp' => [
        'base_url' => env('WAWP_BASE_URL', 'https://api.wawp.net'),
        'instance_id' => env('WAWP_INSTANCE_ID'),
        'access_token' => env('WAWP_ACCESS_TOKEN'),
        // Messages sent per scheduler run (once a minute). Match the number's policy in Wawp:
        // Strict = 1 for a new number's first week, then Standard = 3.
        'per_minute' => (int) env('WAWP_PER_MINUTE', 3),
    ],

    'whatsapp' => [
        'token' => env('WHATSAPP_TOKEN'),
        'phone_number_id' => env('WHATSAPP_PHONE_NUMBER_ID'),
        'api_version' => env('WHATSAPP_API_VERSION', 'v21.0'),
        'language' => env('WHATSAPP_TEMPLATE_LANGUAGE', 'ar'),
        // e.g. {"booking_confirmation": {"name": "zad_booking", "params": ["name","date","time","doctor","branch"]}}
        'templates' => json_decode((string) env('MESSAGING_WHATSAPP_TEMPLATES', '{}'), true) ?: [],
    ],
];
