# 09. Production storage for medical files
Status: needs-info

The Flysystem Google Drive adapter does not support Guzzle 8 (Laravel 13), see ADR 0004. Options:
1. Write a minimal Drive adapter (resumable upload + download stream) on the Drive REST API.
2. Use an S3-compatible bucket (Cloudflare R2) with Laravel's built-in `s3` driver: no custom code.

Needs the client's answer: Google Workspace or plain Gmail, and whether R2 is acceptable.
