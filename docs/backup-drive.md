# ربط النسخ الاحتياطي بـ Google Drive بتاع المركز

> مرة واحدة بس. اللي يعملها: صاحب حساب جوجل بتاع المركز، مع المطوّر على SSH. القرار في [ADR 0010](adr/0010-offsite-backup-on-google-drive.md).

كل ليلة الساعة 3 الفجر النظام بياخد نسخة من قاعدة البيانات. بعد الربط، النسخة بتتشفّر وتترفع على Google Drive بتاع المركز، وبيفضل هناك آخر 30 نسخة بس.

## 1. كلمة سر النسخ
- اختاروا كلمة سر طويلة (16 حرف على الأقل) واحفظوها في مدير كلمات سر، ونسخة منها مع د. محمد.
- **من غيرها مفيش حد يقدر يفتح النسخ**، حتى إحنا. ولو ضاعت، النسخ اللي على Drive مالهاش لازمة.

## 2. عميل OAuth على Google Cloud (من حساب المركز)
1. افتحوا console.cloud.google.com وادخلوا بحساب المركز.
2. اعملوا مشروع جديد باسم «Zad Backups».
3. من **APIs & Services ← Library** دوروا على **Google Drive API** ودوسوا **Enable**.
4. من **OAuth consent screen**:
   - اختاروا **External**.
   - اكتبوا اسم التطبيق وإيميل المركز.
   - بعد ما تخلص الشاشة دوسوا **Publish app** عشان يبقى «In production». لو فضل «Testing» جوجل بيقطع الربط بعد 7 أيام والنسخ بتقف.
5. من **Credentials ← Create credentials ← OAuth client ID**:
   - النوع **Desktop app**.
   - انسخوا الـ **Client ID** والـ **Client secret**.

## 3. الربط من السيرفر
```bash
ssh zad-prod -t "cd ~/domains/api.zaddentalcenter.com/laravel && /opt/alt/php84/usr/bin/php artisan backup:drive-connect"
```
- الأمر بيسأل على الـ Client ID، والـ secret، وكلمة سر النسخ مرتين (المخفي مش بيظهر وانت بتكتبه).
- بيطبع لينك. افتحوه، ادخلوا بحساب المركز، ووافقوا. لو ظهر «Google hasn't verified this app» دوسوا Advanced ثم Continue، وده طبيعي.
- المتصفح هيروح لصفحة «localhost» مش هتفتح. ده طبيعي. انسخوا العنوان كله من شريط العنوان والصقوه في الأمر.
- الأمر بيعمل فولدر «Zad Dental backups» على Drive، ويكتب الإعدادات في `.env` بنفسه بعد ما ياخد نسخة منه، ومفيش ولا سر بيظهر على الشاشة.

## 4. التأكد
- `php artisan backup:database`: المفروض يطبع «Encrypted copy uploaded to Google Drive».
- شاشة «حالة النظام» بتبين وقت آخر نسخة على Drive.

## استرجاع نسخة من Drive
1. نزّلوا الملف `zad-….sql.gz.enc` من الفولدر.
2. `php artisan backup:decrypt zad-….sql.gz.enc` وبيسأل على كلمة السر.
3. `gunzip < zad-….sql.gz | mysql -u USER -p DATABASE`
