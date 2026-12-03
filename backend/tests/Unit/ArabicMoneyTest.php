<?php

use App\Support\ArabicMoney;

it('writes invoice totals in Arabic words', function (int $piasters, string $words) {
    expect(ArabicMoney::words($piasters))->toBe($words);
})->with([
    'the handwritten invoice' => [1_020_000, 'عشرة آلاف ومائتان جنيه مصري فقط لا غير'],
    'one root canal' => [180_000, 'ألف وثمانمائة جنيه مصري فقط لا غير'],
    'a zirconia crown' => [330_000, 'ثلاثة آلاف وثلاثمائة جنيه مصري فقط لا غير'],
    'tens and ones' => [2_500_000 + 4_500, 'خمسة وعشرون ألف وخمسة وأربعون جنيه مصري فقط لا غير'],
    'two thousand' => [200_000, 'ألفان جنيه مصري فقط لا غير'],
    'a million' => [100_000_000, 'مليون جنيه مصري فقط لا غير'],
    'piasters' => [25_050, 'مائتان وخمسون جنيه مصري وخمسون قرش فقط لا غير'],
    'zero' => [0, 'صفر جنيه مصري فقط لا غير'],
]);
