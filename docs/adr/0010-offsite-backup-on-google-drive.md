# 0010. Encrypted off-server backup on the center's Google Drive

Date: 2026-12-10 · Status: accepted (waiting for the center to connect its account)

## Context
`backup:database` dumps the database every night at 03:00 and keeps 30 days, but only on the same Hostinger server. Since December 10 that database holds real patients, their balances and the center's stock: losing the server or the account would lose all of it.

## Decision
After each nightly dump, once Google Drive is connected, the dump is encrypted and uploaded to a folder on **the center's** Google Drive, and only the 30 newest copies are kept there.
- **Encryption** (`app/Backups/BackupCrypto.php`): AES-256-GCM in 4 MB chunks, with the key derived by PBKDF2 from `BACKUP_PASSPHRASE`. Each chunk is bound to its number and to a last-chunk flag, so a copy that was reordered or cut short is refused. The passphrase is the center's and is kept outside the server too; it is deliberately not `APP_KEY`, which would be lost with the server.
- **Drive** (`app/Backups/GoogleDrive.php`): an OAuth refresh token, not a service account, so it works on a plain Gmail account as well as Workspace. The `drive.file` scope only lets the app see files it created.
- **Connecting** is a one-time `php artisan backup:drive-connect` run by whoever owns the center's Google account (steps in [backup-drive.md](../backup-drive.md)). Until then nothing leaves the server.
- **Failures** of the Drive copy are reported but never fail the local backup. The System health screen shows when the last copy reached Drive and turns red when it is older than 26 hours.
- **Restoring** from Drive: `php artisan backup:decrypt <file>.enc`, then the usual `gunzip … | mysql`.

## Consequences
- Without the passphrase the copies on Drive cannot be read, by anyone. The center must keep it somewhere safe (a password manager), not only on the server.
- If the refresh token is revoked (password change, removed access), uploads stop and the System screen goes red until `backup:drive-connect` is run again.
- Google Drive's free 15 GB covers years of dumps at today's size (about 0.5 MB a night).
