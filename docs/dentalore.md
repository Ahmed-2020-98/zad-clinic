# Dentalore: البرنامج القديم بتاع المركز

> الرابط: https://clinic.nebras-dentalore.com/zaddentalcenter/
> برنامج إدارة عيادات أسنان (من نبراس)، والمركز لسه شغال عليه لحد يوم الانتقال.
> الملف ده بيوصف اللي جوه البرنامج من استكشاف 7 ديسمبر 2026 (قراءة وتصدير بس، من غير أي تعديل).
> آخر تحديث: 8 ديسمبر 2026

## نظرة سريعة

| | |
|---|---|
| الدخول | اسم مستخدم وكلمة سر من صفحة `Account/Login`. صاحب الحساب بيدخل بنفسه |
| الفروع | فرع واحد بس اسمه «ZAD Dental Center». المنصورة مش فرع، هي دكتور اسمه «Mansouradrmohamed Abdelghani» |
| العيادات (الكراسي) | عيادة واحدة: «Clinic 1» |
| عدد المرضى | 4,874 |
| الإجراءات | 74 إجراء في قايمة الأسعار |
| الواجهة | ASP.NET MVC، والجداول Kendo Grid (الجدول بيرجّع 50 صف بالكتير في المرة) |

## الأقسام والصفحات

كل الروابط بتبدأ بـ `https://clinic.nebras-dentalore.com/zaddentalcenter/`

### الرئيسية والإحصائيات
- `Statistics/Home`: لوحة الإحصائيات (أول صفحة بعد الدخول)
- `Scheduler/Home`: جدول المواعيد
- `Visits/Index`: الزيارات
- `Patient/WorkList`: قايمة شغل اليوم
- `Recall/PatientRecall`: تذكير المرضى بالمتابعة

### المرضى
- `Patient/Search`: البحث وقايمة كل المرضى
- ملف المريض، وكل تاب صفحة لوحدها:
  - `Overview`: ملخص المريض
  - `Info`: البيانات
  - `Appointment`: المواعيد
  - `Chart`: خريطة الأسنان
  - `Procedure`: الإجراءات
  - `Ledger`: كشف الحساب (بيفتح من جوه ملف المريض بس، الدخول المباشر عليه بيدي خطأ)
  - `Prescription`: الروشتات
  - `Image`: الأشعة والصور
  - `Documents`: المستندات
  - `Emr`: الملف الطبي
- `Patient/MergePatients`: دمج المرضى المكررين
- `Procedures/Index`: الإجراءات

### الحسابات (Financial)
- `CashFlow`: حركة الخزنة
- `PatientsBalance`: أرصدة المرضى
- `Expense`: المصروفات
- `VendorExpense`: مصروفات الموردين
- `LabExpense`: مصروفات المعامل
- `ElectronicInvoice`: الفاتورة الإلكترونية

### المعمل والمخزن
- `Lab/LabCase`: حالات المعمل
- المخزن:
  - `Inventory/Dashboard`: لوحة المخزن
  - `Inventory/MainStock`: المخزن الرئيسي
  - `Inventory/SubStocks`: المخازن الفرعية
  - `Inventory/PurchaseOrder`: أوامر الشراء

### الموظفين والرسائل
- `HR/Attendance`: الحضور
- `HR/Providers`: الأطباء
- الرسائل:
  - `Messaging/Dashboard`: لوحة الرسائل
  - `Messaging/Campaign`: الحملات
  - `Messaging/ContactList`: قوايم الأرقام
  - `Messaging/SMSLog`: سجل رسائل SMS
- `Feedback/Dashboard`: آراء المرضى، ومعاها `Feedback/Question` و`Feedback/Log`

### الإعدادات (`Setting/`)
حوالي 39 صفحة، أهمها:

| الصفحة | فيها إيه |
|---|---|
| `PriceList` | قايمة الأسعار: الإجراء والتصنيف والسعر والخصم |
| `ProcedureCategory` | تصنيفات الإجراءات |
| `Provider` / `Physician` / `Employee` | الأطباء والموظفين |
| `Operatory` | العيادات (الكراسي) |
| `Scheduler` | إعدادات المواعيد |
| `Medical` / `Emr` / `ClinicalNotes` / `FormsTemplate` | الأسئلة الطبية وقوالب الملف |
| `Prescription` | قوالب الروشتات |
| `Lab` / `Material` / `PaintType` | المعامل وخاماتها وألوانها |
| `Inventory` / `Product` / `Stock` / `UnitType` / `Vendor` | المخزن والأصناف والموردين |
| `PatientType` / `PaymentSubType` / `PackageType` / `ExpenseCategory` | أنواع المرضى والدفع والباقات والمصروفات |
| `SmsTemplate` / `AutoMessage` / `Chatbot` / `EmailSetting` | الرسائل التلقائية |
| `SecurityGroup` | الصلاحيات |
| `Recall` | قواعد التذكير |
| `Accounting` / `ElectronicInvoiceSetting` | الحسابات والفاتورة الإلكترونية |
| `Backup` | **التصدير لملف Excel** (تحت) |

## الداتا اللي جواه

### المرضى
كل مريض ليه حاجتين:
- `Id`: رقم داخلي (GUID).
- `Id2`: رقم الملف.

رقم الملف **مش فريد**: 95 رقم متكرر عند مريضين. عشان كده بنعتمد على الـ GUID.

أهم الحقول في قايمة المرضى:
- الاسم (`FirstName` و`MiddleName` و`LastName`)
- `Mobile1` و`Phone`
- `Gender` و`BirthDate` و`Age`
- `Address`
- `Allergies` و`HasAllergies` و`MedicalAlerts`
- `Balance` و`RemainingDeposit` و`Points`
- `RegistrationDate` و`LastVisitDate` و`NextVisitDate`
- `PreferredProviderId`
- `Status`

### الأطباء (Providers)
- Dr.Mohamed Abdelghani
- Mansouradrmohamed Abdelghani: ده المنصورة
- Dr.Seif Elislam
- drbilal nasser
- Dr.Hamdy yahia
- Dr.Mohamed Elsebaey
- Dr. Zeyad Mohsen

### الإجراءات
74 إجراء، متقسمين كده:

| التصنيف | عدد الإجراءات |
|---|---|
| جراحة | 15 |
| أطفال | 12 |
| تقويم | 9 |
| تركيبات ثابتة | 9 |
| عصب | 8 |
| تلميع وإزالة جير | 6 |
| زراعة | 6 |
| حشوات | 5 |
| كشف | 2 |
| أطقم متحركة | 2 |

### المواعيد
- **حالات الموعد:**
  - Unconfirmed
  - Confirmed
  - Checked In
  - In Progress
  - Checked Out
  - Completed
  - Cancelled
  - Missed
- **مدة الموعد:** غالبًا 30 دقيقة، ساعات 15 أو 60.
- **حجم الشغل:** آخر شهر فيه حوالي 820 موعد.

## التصدير (Settings → Backup)

- بيطلع ملف Excel، وأقصى مدة سنة واحدة في المرة.
- كل نسخة احتياطية بتتسجل جوه Dentalore.
- قايمة المرضى في الملف بتتفلتر بتاريخ التسجيل، عشان كده الأحسن نسحب المرضى كلهم من جدول البحث.

الملف فيه الشيتات دي:

| الشيت | الأعمدة |
|---|---|
| Patient | Id، SSN، الاسم، Gender، BirthDate، Age، Occupation، Address1، Mobile، Home، Work، ReferredIn، PriceList، Branch… |
| Appointments | VisitDate، PatientId، PatientName، Operatory، Provider، Length، Status، InitialProcedures، TreatmentPlanProcedures، Urgent، ASAP |
| Prescription | PatientId، PrescriptionDate، Provider، Drugs، Status |
| Expenses | ExpenseCategory، ExpenseItem، ExpenseDate، Amount |

## اللي اتنقل لسيستمنا

اتنقل على zaddentalcenter.com يوم 7 ديسمبر 2026:
- المرضى: 4,874.
- الإجراءات: 74 بأسعارها.
- الأطباء: 4 حسابات موقوفة.
- المواعيد الجاية: 232.

**الأرصدة:** اتنقلت يوم 10 ديسمبر 2026: 574 مريض، عليهم 3,430,050.01 وواحد ليه 7,000 (الصافي 3,423,050.01)، ومعاهم 9 مرضى جداد اتسجلوا بعد 7 ديسمبر. بتتعاد يوم الانتقال (تفاصيلها في [migration.md](migration.md)).

**ما اتنقلش (بقرار):**
- تاريخ المدفوعات والإجراءات القديم (الرصيد بس هو اللي اتنقل).
- الخطط العلاجية.
- الروشتات القديمة.
- المصروفات والمخزن والمعمل.

خطوات السحب والتحويل في [migration.md](migration.md)، والسكربتات في `scripts/dentalore/`.

## ملاحظات للمرة الجاية

- **الصلاحية:** قراءة وتصدير بس. ممنوع أي تعديل أو حذف أو حفظ جوه Dentalore.
- **التحميل:** Chrome بيوقف التحميلات المتكررة من الموقع، فصاحب الحساب بيدوس Download بنفسه.
- **يوم الانتقال:** نعيد السحب ونعمل import تاني. الـ import بيضيف الجديد بس، وتعديلات المرضى القدام مش بتتنقل.
