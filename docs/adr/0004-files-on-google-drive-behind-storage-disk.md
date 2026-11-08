# 0004. Medical files on Google Drive behind a Laravel disk

Date: 2026-11-08 · Status: accepted

## Context
X-rays, CBCT, STL and DICOM files can be hundreds of MB and must be kept forever. The client chose Google Drive; it is unknown whether they have Google Workspace.

## Decision
- Files go through a Laravel filesystem disk named `medical`. Its driver is configuration: `google` (Drive) in production, `local` in development; R2/S3 is possible without code changes.
- Drive is connected with OAuth to the center's account (or a Service Account on a Shared Drive if they have Workspace), inside a dedicated folder.
- Browser uploads in chunks to Laravel; a queued job streams the assembled file to the disk.
- Files are never deleted by the system; the database row keeps the disk path, type, size and checksum.
- Downloads go through the API (permission check), never through a public Drive link.

## Consequences
Drive API quotas and latency apply; the abstraction keeps a migration to object storage cheap.

## Status note (2026-11-08)
`masbug/flysystem-google-drive-ext` (the usual Flysystem Drive adapter) does not install on Laravel 13 because it pins Guzzle ≤ 7 while Laravel 13 ships Guzzle 8. The `medical` disk therefore runs on `local` for now. Before go-live either a small custom Flysystem adapter on Drive's REST API is written, or the client accepts an S3-compatible bucket (R2), which works with Laravel's built-in `s3` driver. Tracked in `.scratch/zad-system/issues/09-google-drive-adapter.md`.
