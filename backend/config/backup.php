<?php

/*
 * Nightly database backup (backup:database) and its encrypted copy on Google Drive (ADR 0010).
 * The Drive copy is made only when the passphrase and all four Drive settings are set; until then
 * the backup stays on this server only. The passphrase is the center's: without it the copies on
 * Drive cannot be read, and it is not APP_KEY so a lost server does not take it along.
 */
return [
    'keep_days' => (int) env('BACKUP_KEEP_DAYS', 30),

    'passphrase' => env('BACKUP_PASSPHRASE'),

    'drive' => [
        'client_id' => env('BACKUP_DRIVE_CLIENT_ID'),
        'client_secret' => env('BACKUP_DRIVE_CLIENT_SECRET'),
        'refresh_token' => env('BACKUP_DRIVE_REFRESH_TOKEN'),
        'folder_id' => env('BACKUP_DRIVE_FOLDER_ID'),
        'keep' => (int) env('BACKUP_DRIVE_KEEP', 30),
    ],
];
