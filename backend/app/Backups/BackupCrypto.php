<?php

namespace App\Backups;

use RuntimeException;

/**
 * Encrypts a backup before it leaves the server (ADR 0010). AES-256-GCM, with the key derived by
 * PBKDF2 from BACKUP_PASSPHRASE, which the center keeps outside this server: a lost server must not
 * take the only key with it, so APP_KEY is not used.
 *
 * File: "ZADBK1" | salt (16) | iv prefix (8) | chunks. Each chunk is: last flag (1) | length (4) |
 * tag (16) | ciphertext, encrypted with iv = prefix | chunk number, and the chunk number and last flag
 * as associated data, so chunks cannot be reordered, dropped or cut off without the tag failing.
 */
final class BackupCrypto
{
    private const MAGIC = 'ZADBK1';

    private const CHUNK = 4 * 1024 * 1024;

    private const ROUNDS = 200_000;

    public static function encrypt(string $in, string $out, string $passphrase): void
    {
        self::requirePassphrase($passphrase);
        $salt = random_bytes(16);
        $prefix = random_bytes(8);
        $key = self::key($passphrase, $salt);

        $src = self::open($in, 'rb');
        $dst = self::open($out, 'wb');
        try {
            fwrite($dst, self::MAGIC.$salt.$prefix);
            $chunk = (string) fread($src, self::CHUNK);
            for ($n = 0; ; $n++) {
                $next = feof($src) ? '' : (string) fread($src, self::CHUNK);
                $last = $next === '' && feof($src);
                $tag = '';
                $cipher = openssl_encrypt($chunk, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $prefix.pack('N', $n), $tag, self::aad($n, $last));
                if ($cipher === false) {
                    throw new RuntimeException('Encryption failed.');
                }
                fwrite($dst, ($last ? "\1" : "\0").pack('N', strlen($cipher)).$tag.$cipher);
                if ($last) {
                    break;
                }
                $chunk = $next;
            }
        } finally {
            fclose($src);
            fclose($dst);
        }
    }

    public static function decrypt(string $in, string $out, string $passphrase): void
    {
        self::requirePassphrase($passphrase);
        $src = self::open($in, 'rb');
        $dst = self::open($out, 'wb');
        try {
            if (fread($src, 6) !== self::MAGIC) {
                throw new RuntimeException('Not a Zad backup file.');
            }
            $salt = (string) fread($src, 16);
            $prefix = (string) fread($src, 8);
            $key = self::key($passphrase, $salt);
            for ($n = 0; ; $n++) {
                $head = (string) fread($src, 21);
                if (strlen($head) !== 21) {
                    throw new RuntimeException('The backup file is cut off.');
                }
                $last = $head[0] === "\1";
                $length = unpack('N', substr($head, 1, 4))[1];
                $tag = substr($head, 5, 16);
                $cipher = $length > 0 ? (string) fread($src, $length) : '';
                $plain = openssl_decrypt($cipher, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $prefix.pack('N', $n), $tag, self::aad($n, $last));
                if ($plain === false) {
                    throw new RuntimeException('Wrong passphrase, or the backup file is damaged.');
                }
                fwrite($dst, $plain);
                if ($last) {
                    break;
                }
            }
        } catch (RuntimeException $e) {
            fclose($dst);
            @unlink($out);
            throw $e;
        } finally {
            fclose($src);
            if (is_resource($dst)) {
                fclose($dst);
            }
        }
    }

    private static function key(string $passphrase, string $salt): string
    {
        return hash_pbkdf2('sha256', $passphrase, $salt, self::ROUNDS, 32, true);
    }

    private static function aad(int $n, bool $last): string
    {
        return self::MAGIC.pack('N', $n).($last ? "\1" : "\0");
    }

    private static function requirePassphrase(string $passphrase): void
    {
        if (mb_strlen($passphrase) < 12) {
            throw new RuntimeException('BACKUP_PASSPHRASE must be at least 12 characters.');
        }
    }

    /** @return resource */
    private static function open(string $path, string $mode)
    {
        $handle = @fopen($path, $mode);
        if (! $handle) {
            throw new RuntimeException("Cannot open {$path}.");
        }

        return $handle;
    }
}
