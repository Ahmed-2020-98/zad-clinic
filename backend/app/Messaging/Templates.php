<?php

namespace App\Messaging;

use App\Models\MessageTemplate;

/**
 * The patient message texts (M-13). Built-in Arabic defaults; the admin edits or disables
 * them from settings, and an edit is stored as a MessageTemplate row with the same key.
 * Placeholders are {name}; unknown ones stay as written so a typo is visible in the log.
 */
final class Templates
{
    /** Placeholders every message can use; specific kinds add their own (see VARS). */
    public const COMMON_VARS = ['name', 'file_number', 'branch', 'address', 'branch_phone', 'maps_link'];

    public const VARS = [
        'booking_confirmation' => ['date', 'time', 'doctor'],
        'reminder_24h' => ['date', 'time', 'doctor'],
        'reminder_2h' => ['date', 'time', 'doctor'],
        'welcome' => [],
        'aftercare.surgery' => ['procedure'],
        'aftercare.endodontic' => ['procedure'],
        'aftercare.implant' => ['procedure'],
        'review_request' => ['review_link'],
        'survey' => [],
        'followup_ortho' => ['days'],
        'followup_implant' => ['days'],
        'installment_overdue' => ['amount', 'due_date'],
    ];

    /** Off until the client sends the survey link (it goes in the text itself). */
    private const OFF_BY_DEFAULT = ['survey'];

    public const DEFAULTS = [
        'booking_confirmation' => 'أهلاً {name}، تم تأكيد حجزك في مركز زاد لطب الأسنان – فرع {branch} يوم {date} الساعة {time} مع {doctor}. العنوان: {address} {maps_link} ولو حابب تغيّر الميعاد كلّمنا على {branch_phone}.',
        'reminder_24h' => 'تذكير من مركز زاد: ميعادك بكرة {date} الساعة {time} مع {doctor} في فرع {branch}. مستنيينك.',
        'reminder_2h' => 'ميعادك النهارده الساعة {time} في مركز زاد – فرع {branch}. ياريت توصل قبلها بعشر دقايق. {maps_link}',
        'welcome' => 'أهلاً بيك في مركز زاد لطب الأسنان يا {name}. رقم ملفك {file_number}. لأي استفسار كلّمنا على {branch_phone}.',
        'aftercare.surgery' => 'تعليمات بعد {procedure}: اضغط على الشاش نص ساعة، وماتتمضمضش ولا تشرب بشفاطة أول 24 ساعة، وكُل أكل طري وبارد النهارده، والتزم بالروشتة. لو النزيف مستمر كلّمنا على {branch_phone}.',
        'aftercare.endodontic' => 'بعد {procedure}: ماتمضغش على السن لحد الحشو النهائي أو التاج، وشوية ألم خفيف أول يومين طبيعي. لو ظهر تورّم كلّمنا على {branch_phone}.',
        'aftercare.implant' => 'بعد {procedure}: كمّادات تلج أول 24 ساعة، وأكل طري، وبلاش تدخين، والتزم بالمضاد والمسكّن. ميعاد المتابعة مهم جداً. للطوارئ: {branch_phone}.',
        'review_request' => 'شكراً لزيارتك يا {name}. رأيك يفرق معانا، ممكن تقيّمنا على جوجل من هنا: {review_link}',
        'survey' => 'يا {name}، خلّصنا خطة علاجك الحمد لله. ساعدنا نتحسّن بإجابة استبيان قصير (دقيقة واحدة): ضع رابط الاستبيان هنا',
        'followup_ortho' => 'يا {name}، وحشتنا! عدّى {days} يوم على آخر متابعة لتقويمك، والمتابعة المنتظمة بتفرق في النتيجة. احجز ميعادك على {branch_phone}.',
        'followup_implant' => 'يا {name}، فاضل خطوات في علاج الزراعة. علشان النتيجة تبقى مظبوطة احجز ميعادك الجاي على {branch_phone}.',
        'installment_overdue' => 'يا {name}، نفكّرك بقسط قيمته {amount} كان مستحق يوم {due_date}. للاستفسار كلّمنا على {branch_phone}.',
    ];

    /** @return array{key: string, body: string, is_active: bool, default: string, customized: bool, vars: list<string>} */
    public static function get(string $key): array
    {
        $row = MessageTemplate::where('key', $key)->first();

        return [
            'key' => $key,
            'body' => $row?->body ?? self::DEFAULTS[$key],
            'is_active' => $row ? $row->is_active : ! in_array($key, self::OFF_BY_DEFAULT, true),
            'default' => self::DEFAULTS[$key],
            'customized' => (bool) $row,
            'vars' => [...self::COMMON_VARS, ...self::VARS[$key]],
        ];
    }

    public static function all(): array
    {
        return array_map(self::get(...), array_keys(self::DEFAULTS));
    }

    public static function exists(string $key): bool
    {
        return array_key_exists($key, self::DEFAULTS);
    }

    public static function render(string $body, array $vars): string
    {
        $pairs = [];
        foreach ($vars as $name => $value) {
            $pairs['{'.$name.'}'] = (string) $value;
        }

        // Collapse the gap an empty value (no maps link yet, say) leaves behind.
        return trim(preg_replace('/ {2,}/u', ' ', strtr($body, $pairs)));
    }
}
