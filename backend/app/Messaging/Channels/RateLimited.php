<?php

namespace App\Messaging\Channels;

use RuntimeException;

/** The provider asked us to slow down. The message waits and is tried again; it is not a failed attempt. */
class RateLimited extends RuntimeException
{
    public function __construct(public readonly int $retryAfter, string $message = 'Rate limited')
    {
        parent::__construct($message);
    }
}
