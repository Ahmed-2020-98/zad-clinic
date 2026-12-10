<?php

namespace App\Backups;

use GuzzleHttp\Psr7\Utils;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * The center's Google Drive, for the encrypted off-server backup copies (ADR 0010). OAuth with a
 * refresh token from backup:drive-connect, so a Gmail account works as well as Workspace; the
 * drive.file scope lets the app see only the files it created itself.
 */
final class GoogleDrive
{
    public const SCOPE = 'https://www.googleapis.com/auth/drive.file';

    public const REDIRECT = 'http://localhost';

    private const API = 'https://www.googleapis.com';

    private ?string $token = null;

    public static function configured(): bool
    {
        $drive = config('backup.drive');

        return filled(config('backup.passphrase')) && filled($drive['client_id']) && filled($drive['client_secret'])
            && filled($drive['refresh_token']) && filled($drive['folder_id']);
    }

    public static function consentUrl(string $clientId): string
    {
        return 'https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query([
            'client_id' => $clientId, 'redirect_uri' => self::REDIRECT, 'response_type' => 'code',
            'scope' => self::SCOPE, 'access_type' => 'offline', 'prompt' => 'consent',
        ]);
    }

    /** Trades the code from the consent screen for a refresh token. */
    public static function refreshTokenFor(string $clientId, string $clientSecret, string $code): string
    {
        $response = Http::asForm()->timeout(20)->post('https://oauth2.googleapis.com/token', [
            'client_id' => $clientId, 'client_secret' => $clientSecret, 'code' => $code,
            'redirect_uri' => self::REDIRECT, 'grant_type' => 'authorization_code',
        ]);
        $token = $response->json('refresh_token');
        if ($response->failed() || ! $token) {
            throw new RuntimeException('Google refused the code: '.($response->json('error_description') ?? $response->json('error') ?? $response->status()));
        }

        return $token;
    }

    public function __construct(private readonly array $config) {}

    public static function fromConfig(): self
    {
        return new self(config('backup.drive'));
    }

    public function createFolder(string $name): string
    {
        $response = $this->api()->post(self::API.'/drive/v3/files', ['name' => $name, 'mimeType' => 'application/vnd.google-apps.folder']);
        $this->check($response, 'create the folder');

        return $response->json('id');
    }

    /** Uploads a file into the backup folder (resumable, so large files go in one stream). Returns its id. */
    public function upload(string $path): string
    {
        $start = $this->api()->withHeaders([
            'X-Upload-Content-Type' => 'application/octet-stream',
            'X-Upload-Content-Length' => (string) filesize($path),
        ])->post(self::API.'/upload/drive/v3/files?uploadType=resumable', [
            'name' => basename($path), 'parents' => [$this->config['folder_id']],
        ]);
        $this->check($start, 'start the upload');
        $location = $start->header('Location');

        $stream = Utils::streamFor(fopen($path, 'rb'));
        $done = Http::withToken($this->token())->timeout(600)
            ->withBody($stream, 'application/octet-stream')->put($location);
        $this->check($done, 'upload the backup');

        return $done->json('id');
    }

    /** Deletes the oldest backups in the folder, keeping the newest $keep. Returns how many went. */
    public function prune(int $keep): int
    {
        $list = $this->api()->get(self::API.'/drive/v3/files', [
            'q' => "'{$this->config['folder_id']}' in parents and trashed = false",
            'orderBy' => 'createdTime desc', 'fields' => 'files(id,name,createdTime)', 'pageSize' => 1000,
        ]);
        $this->check($list, 'list the backups');

        $old = array_slice($list->json('files') ?? [], $keep);
        foreach ($old as $file) {
            $this->check($this->api()->delete(self::API.'/drive/v3/files/'.$file['id']), 'delete an old backup');
        }

        return count($old);
    }

    private function api()
    {
        return Http::withToken($this->token())->acceptJson()->timeout(60);
    }

    private function token(): string
    {
        if ($this->token) {
            return $this->token;
        }
        $response = Http::asForm()->timeout(20)->post('https://oauth2.googleapis.com/token', [
            'client_id' => $this->config['client_id'], 'client_secret' => $this->config['client_secret'],
            'refresh_token' => $this->config['refresh_token'], 'grant_type' => 'refresh_token',
        ]);
        $this->check($response, 'sign in to Google');

        return $this->token = $response->json('access_token');
    }

    private function check($response, string $doing): void
    {
        if ($response->failed()) {
            $why = $response->json('error.message') ?? $response->json('error_description') ?? $response->json('error') ?? $response->status();
            throw new RuntimeException("Google Drive: could not {$doing}: ".(is_string($why) ? $why : json_encode($why)));
        }
    }
}
