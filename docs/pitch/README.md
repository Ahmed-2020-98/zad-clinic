# عرض نظام زاد — بأسلوب Shark Tank

عرض للمركز ولد. محمد: ليه النظام ده هيغيّر شغل المركز، وإيه المطلوب عشان نبدأ.

| الملف | إيه اللي فيه |
|---|---|
| [zad-pitch.pdf](zad-pitch.pdf) | الشرايح (١٣ شريحة) للعرض على الشاشة |
| [script.md](script.md) | هتقول إيه في كل شريحة، وأسئلة الشاركس وإجاباتها |
| [pitch.html](pitch.html) | مصدر الشرايح، لو حبيت تعدّل فيها |
| [screens/](screens) | لقطات من النظام، كلها بيانات تجريبية |

## إزاي تعرض

1. افتح `zad-pitch.pdf` على الشاشة الكاملة.
2. خليك في حوالي ١٠ دقايق للعرض، وسيب ٥ دقايق للأسئلة.
3. بعد الشريحة رقم ١١ ممكن تفتح النظام على الهوا: الموقع على zaddentalcenter.com، ولوحة التشغيل على app.zaddentalcenter.com.
4. اقفل بالشريحة ١٢: ابعت بعدها قائمة المتطلبات (`docs/client/remaining-whatsapp.txt`) على الواتساب.

## تعديل الشرايح

عدّل `pitch.html`، وبعدين طلّع الـ PDF من جديد:

```bash
cd docs/pitch && "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-pdf-header-footer --virtual-time-budget=10000 --print-to-pdf="$PWD/zad-pitch.pdf" "file://$PWD/pitch.html"
```

> كل الأرقام في العرض حقيقية من النظام أو من أسعار المركز. المثال في الشريحة ٣ مكتوب عليه «مثال توضيحي».
