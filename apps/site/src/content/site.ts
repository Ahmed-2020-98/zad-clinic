/**
 * Public website content. Edit here; fields left empty are hidden on the page.
 * Phone numbers, addresses and map links must come from the center (spec: open questions).
 */
export const branches = [
  { code: "MN", name: "منية النصر", address: "", phone: "", mapsUrl: "" },
  { code: "MS", name: "المنصورة", address: "", phone: "", mapsUrl: "" },
];

export const services = [
  { title: "تقويم الأسنان", body: "تقويم ثابت وشفاف بخطة مرحلية واضحة، ومتابعة منتظمة لكل مرحلة حتى الابتسامة النهائية." },
  { title: "زراعة الأسنان", body: "تخطيط دقيق بالأشعة ثلاثية الأبعاد CBCT قبل الزراعة، لنتيجة ثابتة تدوم." },
  { title: "علاج الجذور", body: "علاج العصب وحشو القنوات بهدوء، للحفاظ على سنك الطبيعي بدل خلعه." },
  { title: "التركيبات والتيجان", body: "تيجان وجسور بخامات متعددة تناسب حالتك وميزانيتك، بتنفيذ معامل موثوقة." },
  { title: "تجميل الأسنان", body: "تبييض وفينير وتصميم ابتسامة متناسقة مع ملامح وجهك." },
  { title: "أسنان الأطفال", body: "زيارة أولى بلا خوف، ورعاية هادئة حتى اكتمال الأسنان الدائمة." },
];

export const steps = [
  { title: "احجز", body: "املأ النموذج، ويتصل بك الاستقبال لتأكيد الموعد المناسب." },
  { title: "شخّص", body: "فحص كامل وأشعة عند الحاجة، وخطة علاج مكتوبة بأسعارها." },
  { title: "اتعالج", body: "خطوة بخطوة في العيادة، ومعاك تعليمات واضحة بعد كل إجراء." },
  { title: "تابع", body: "نفكّرك بمواعيد المتابعة، وملفك محفوظ في الفرعين." },
];

/**
 * Real patient reviews only (e.g. copied from the branches' Google Maps pages, with permission).
 * The section stays hidden while this list is empty.
 */
export const testimonials: { quote: string; name: string; source?: string }[] = [];
