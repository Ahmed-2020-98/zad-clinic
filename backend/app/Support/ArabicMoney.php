<?php

namespace App\Support;

/**
 * An amount in Egyptian pounds written out in Arabic, as on a handwritten invoice:
 * 10,200.00 → «عشرة آلاف ومائتان جنيه مصري فقط لا غير». Money is in piasters (ADR 0005).
 */
final class ArabicMoney
{
    private const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة',
        'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];

    private const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];

    private const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

    public static function words(int $piasters): string
    {
        $piasters = abs($piasters);
        $pounds = intdiv($piasters, 100);
        $rest = $piasters % 100;

        $text = ($pounds === 0 ? 'صفر' : self::number($pounds)).' جنيه مصري';
        if ($rest > 0) {
            $text .= ' و'.self::number($rest).' قرش';
        }

        return $text.' فقط لا غير';
    }

    /** 1 … 999,999,999 in words. */
    public static function number(int $n): string
    {
        $parts = [];
        foreach ([[1_000_000, 'مليون', 'مليونان', 'ملايين'], [1_000, 'ألف', 'ألفان', 'آلاف']] as [$size, $one, $two, $few]) {
            $count = intdiv($n, $size);
            $n %= $size;
            if ($count === 0) {
                continue;
            }
            $parts[] = match (true) {
                $count === 1 => $one,
                $count === 2 => $two,
                $count <= 10 => self::belowThousand($count).' '.$few,
                default => self::belowThousand($count).' '.$one,
            };
        }
        if ($n > 0) {
            $parts[] = self::belowThousand($n);
        }

        return implode(' و', $parts);
    }

    private static function belowThousand(int $n): string
    {
        $parts = [];
        if ($n >= 100) {
            $parts[] = self::HUNDREDS[intdiv($n, 100)];
            $n %= 100;
        }
        if ($n >= 20) {
            $ones = $n % 10;
            $parts[] = $ones ? self::ONES[$ones].' و'.self::TENS[intdiv($n, 10)] : self::TENS[intdiv($n, 10)];
        } elseif ($n > 0) {
            $parts[] = self::ONES[$n];
        }

        return implode(' و', $parts);
    }
}
