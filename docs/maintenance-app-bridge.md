# ربط تطبيق «مساعد الصيانة الذكي» بمكتب MY TEAM

> **الهدف:** المكتب يرسل صورة/نصًا إلى تطبيق الصيانة، والتطبيق يرجّع النتيجة المنظمة (سيريال، ماركة، موديل، ضمان…) ليتم استكمال بطاقة الطلب قبل حقنها في ERP.
>
> **القناة:** `window.postMessage` داخل نفس التبويب. لا REST، ولا Firebase، ولا تعديل على قاعدة البيانات.

---

## 1. العقد (Contract)

### المكتب → التطبيق

```js
{
  source: "MYTEAM_OFFICE",
  type: "MT_HELLO"
}
```

```js
{
  source: "MYTEAM_OFFICE",
  type: "MT_ANALYZE_REQUEST",
  jobId: "job_...",
  payload: {
    orderId: "ord_...",          // معرف داخلي للمكتب (مش CAS)
    image: "data:image/jpeg;base64,...", // أو null
    name: "label.jpg",
    mime: "image/jpeg",
    text: "نص إضافي إن وجد"
  }
}
```

### التطبيق → المكتب

```js
{ source: "MAINTENANCE_APP", type: "MT_READY", version: "1" }
```

```js
{ source: "MAINTENANCE_APP", type: "MT_ACCEPTED", jobId: "job_..." }
```

```js
{
  source: "MAINTENANCE_APP",
  type: "MT_ANALYZE_RESULT",
  jobId: "job_...",
  ok: true,
  result: {
    serialNumber: "1234567890",
    brand: "كاريير",
    model: "53KHS",
    productType: "تكييف",
    productionDate: "2024-05-15",
    warrantyStatus: "داخل الضمان",
    confidence: 0.92,
    source: "rules",
    raw: {}
  }
}
```

```js
{
  source: "MAINTENANCE_APP",
  type: "MT_ANALYZE_RESULT",
  jobId: "job_...",
  ok: false,
  error: "LABEL_NOT_FOUND"
}
```

---

## 2. المطلوب في التطبيق (ملف واحد)

أضف الكود التالي في نقطة تحميل التطبيق (مثلًا `main.tsx` / `App.tsx` / `useEffect` رئيسي):

```js
// ============================================================================
// MY TEAM bridge — أضف هذا الليسنر مرة واحدة عند تحميل التطبيق
// ============================================================================
window.addEventListener("message", async (event) => {
  if (event.source !== window) return;

  const data = event.data;
  if (!data || data.source !== "MYTEAM_OFFICE") return;

  // 1) Handshake
  if (data.type === "MT_HELLO") {
    window.postMessage(
      { source: "MAINTENANCE_APP", type: "MT_READY", version: "1" },
      "*"
    );
    return;
  }

  // 2) طلب تحليل
  if (data.type === "MT_ANALYZE_REQUEST") {
    const { jobId, payload } = data;

    // أكّد الاستلام فورًا (المكتب ينتظر هذا التأكيد 5 ثوانٍ)
    window.postMessage(
      { source: "MAINTENANCE_APP", type: "MT_ACCEPTED", jobId },
      "*"
    );

    try {
      // ⚠️ استبدل analyzeItem بالدالة الموجودة عندك
      // التي تقبل صورة/نصًا وترجع النتيجة المنظمة.
      const result = await analyzeItem({
        image: payload?.image || null,
        text: payload?.text || "",
        name: payload?.name || "",
        mime: payload?.mime || "",
      });

      window.postMessage(
        {
          source: "MAINTENANCE_APP",
          type: "MT_ANALYZE_RESULT",
          jobId,
          ok: true,
          result: {
            serialNumber: result.serialNumber ?? result.serial ?? null,
            brand: result.brand ?? null,
            model: result.model ?? null,
            productType: result.productType ?? result.product ?? null,
            productionDate: result.productionDate ?? null,
            warrantyStatus: result.warrantyStatus ?? null,
            confidence: result.confidence ?? null,
            source: result.source ?? null,
            raw: result.raw ?? result,
          },
        },
        "*"
      );
    } catch (error) {
      window.postMessage(
        {
          source: "MAINTENANCE_APP",
          type: "MT_ANALYZE_RESULT",
          jobId,
          ok: false,
          error: String(error?.message || error),
        },
        "*"
      );
    }
  }
});
```

---

## 3. شروط مهمة

| الشرط | السبب |
|---|---|
| الليسنر يتسجل **مرة واحدة** فقط | منع تكرار الردود |
| `MT_ACCEPTED` يُرسل **فورًا** قبل التحليل | المكتب يعرف أن التطبيق حي، مش مجرد تاب مفتوح |
| `analyzeItem` هي دالة التطبيق الحالية | مفيش إعادة تنفيذ لمنطق البحث/الـ AI |
| النتيجة ترجع بالحقول أعلاه | `handleMaintenanceResult` في المكتب يقرأها مباشرة |
| لا ترسل `result` بحجم ضخم | `raw` اختياري، ويفضل بدون صور base64 |
| لا تفتح نافذة جديدة | كل شيء داخل نفس التبويب عبر postMessage |

---

## 4. اختبار سريع

من Console على صفحة التطبيق:

```js
window.postMessage(
  {
    source: "MYTEAM_OFFICE",
    type: "MT_ANALYZE_REQUEST",
    jobId: "test-1",
    payload: { image: null, text: "سيريال 1234567890 ماركة كاريير موديل 53KHS" },
  },
  "*"
);
```

لازم تشوف في الـ Console (أو في الشبكة) رسالة `MT_ACCEPTED` ثم `MT_ANALYZE_RESULT` بنفس `jobId`.

---

## 5. ملاحظات أمنية

- الليسنر يتحقق من `event.source === window` فقط.
- لا ينفذ أي كود من الرسالة.
- لا يقرأ `localStorage` ولا يرسل بيانات لأي جهة خارجية.
- `jobId` يُستخدم للمطابقة فقط، ويُتجاهل أي نتيجة بدون `jobId` معلّق.
- الصور تُمرر كـ data URL داخل نفس الصفحة، ولا تُرفع لأي سيرفر خارجي.

---

## 6. المطلوب من مبرمج التطبيق (نسخة قصيرة)

1. أضف الليسنر أعلاه مرة واحدة عند تحميل التطبيق.
2. استبدل `analyzeItem` بالدالة الحالية التي تحلل الملصق/النص.
3. تأكد أن الاستجابة فيها `serialNumber`, `brand`, `model`, `productionDate`, `warrantyStatus`, `confidence`.
4. جرّب الاختبار السريع في القسم 4.
