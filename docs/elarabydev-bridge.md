# ربط MY TEAM بـ ElArabyDev — المطلوب من إضافة العربي ديف

> **الخلاصة:** إضافة MY TEAM هي **الوسيط فقط**. ElArabyDev هي **المنفذ**. مفيش منطق حقن جديد في ElArabyDev — بنستخدم `START_QUEUE` و`STOP_QUEUE` الموجودين بالفعل، وبنقرأ نتيجة الحقن من `activeSession.orders` و`autoReports` الموجودين بالفعل.
>
> المطلوب تعديل **ملفين فقط**: `manifest.json` و`background.js`. ممنوع لمس `content-script.js` أو `engine-orchestrator.js` أو `selectors.json` أو الصلاحيات.

---

## 1. ليه التصميم ده؟

| القرار | السبب |
|---|---|
| الإضافة الجديدة وسيط | مفيش تعارض مع ElArabyDev، ومفيش تعديل على منطق الملء |
| ElArabyDev تنفذ | هي اللي عندها الـ selectors والـ lookups والـ save/verify |
| `START_QUEUE` موجودة | نفس المسار اللي بيستخدمه البوب أب — مضمون ومُختبر |
| `activeSession.orders` موجودة | فيها `saveResult` و`fieldResults` و`existingPortalData` — قراءة تحقق جاهزة |
| `externally_connectable.ids` | يسمح لإضافة MY TEAM فقط بالاتصال، مش أي إضافة |

---

## 2. التعديل الأول: `manifest.json`

أضف المفتاح ده كـ **top-level key** (بجوار `background` أو `permissions`):

```json
"externally_connectable": {
  "ids": ["jdpinnemnegniohkbkgplcnedhaiiklf"]
}
```

- `jdpinnemnegniohkbkgplcnedhaiiklf` هو ID إضافة MY TEAM، ومثبّت بحقل `key` في مانيفستها — مش هيتغير لو النسخة اتنقلت أو اتعاد تثبيتها.
- لو `externally_connectable` موجود بالفعل، أضف الـ ID جوه `ids` بدون حذف الموجود.
- **مش مطلوب** إضافة `matches` ولا `web_accessible_resources` ولا صلاحيات جديدة.

---

## 3. التعديل الثاني: `background.js`

انسخ الكتلة الموجودة في الملف:

```
docs/elarabydev-bridge-snippet.js
```

وحطها في **نهاية `background.js`** بعد آخر `chrome.runtime.onMessage.addListener`. الكتلة:

- مستقلة تمامًا ومغلّفة في `IIFE` — مش هتتعارض مع أي متغير موجود.
- بتستخدم `chrome.runtime.onMessageExternal` فقط.
- بتستخدم `START_QUEUE` و`STOP_QUEUE` الموجودين.
- بتقرأ `currentTask` و`taskQueue` و`lastStatusUpdate` و`activeSession` و`sessionLogs` و`autoReports` من `chrome.storage.local`.
- مش بتضيف أي صلاحية جديدة.

> **مهم:** الكتلة مش بتعدل `registerMessageListener` ولا `processQueueOnLoad` ولا أي دالة موجودة.

---

## 4. بروتوكول الرسائل

كل الرسائل بتيجي من إضافة MY TEAM عبر:

```js
chrome.runtime.sendMessage("ELARABY_EXTENSION_ID", { action: "...", ... })
```

### 4.1 `MT_PING`

```js
{ action: "MT_PING" }
```

الرد:

```json
{ "ok": true, "version": "1.2.0", "hasErpTab": true }
```

الاستخدام: المكتب يتأكد إن ElArabyDev مثبتة وشغالة، وإن فيه تاب للبوابة مفتوح.

---

### 4.2 `MT_ERP_START`

```js
{
  action: "MT_ERP_START",
  tasks: [
    {
      taskId: "mt-1760000000000-a1b2",
      orderId: "CAS1234567890",
      line: "OrderID: CAS1234567890 | Brand: كاريير | Product: تكييف | Model: 53KHS | Serial: 1234567890 | Date: 15/05/2026 | Notes: لا يبرد | Technician: أحمد",
      data: {
        brand: "كاريير",
        product: "تكييف",
        model: "53KHS",
        serial: "1234567890",
        warrantyDate: "15/05/2026",
        status: "داخل الضمان",
        notes: "لا يبرد",
        technician: "أحمد"
      }
    }
  ]
}
```

الرد:

```json
{
  "ok": true,
  "tabId": 123,
  "taskIds": ["mt-1760000000000-a1b2"],
  "erp": { "ok": true }
}
```

السلوك:

1. لو فيه تاب مفتوح على `elarabyportalpfs.powerappsportals.com` → يستخدمه.
2. لو مفيش → يفتح `/en-US/Orders/` وينتظر التحميل.
3. يبعت `START_QUEUE` للتاب بنفس شكل البوب أب.
4. ElArabyDev تفتح البلاغ، تملأ الحقول، تحفظ، وتكتب النتيجة في `activeSession.orders`.

> `line` بنفس صيغة اللصق السريع. `data` بتتفوق على `line` حسب `normalizeTaskData` الموجودة أصلًا.

---

### 4.3 `MT_ERP_STATUS`

```js
{ action: "MT_ERP_STATUS", orderId: "CAS1234567890" }
```

الرد (مثال):

```json
{
  "ok": true,
  "now": 1760000000000,
  "current": { "taskId": "mt-1760000000000-a1b2", "orderId": "CAS1234567890" },
  "queueLength": 0,
  "lastStatus": {
    "taskId": "mt-1760000000000-a1b2",
    "status": "done",
    "message": "اكتمل",
    "timestamp": 1760000000000
  },
  "session": {
    "id": "batch-1760000000000",
    "startTime": "2026-05-15T10:00:00.000Z",
    "endTime": null,
    "orderCount": 1
  },
  "order": {
    "orderId": "CAS1234567890",
    "status": "done",
    "timestamp": "2026-05-15T10:01:30.000Z",
    "injectedData": { "serial": "1234567890", "brand": "كاريير", "model": "53KHS" },
    "existingPortalData": { "serial": "1234567890", "brand": "كاريير", "model": "53KHS" },
    "fieldResults": {
      "serial": { "ok": true, "value": "1234567890" },
      "brand": { "ok": true, "selected": "كاريير" },
      "model": { "ok": true, "selected": "53KHS" }
    },
    "saveResult": { "ok": true, "verifiedVia": "waitForSaveComplete" },
    "pageDetails": { "...": "..." }
  },
  "report": { "...": "تقرير SAVE_REPORT كما هو" }
}
```

> الشكل الفعلي لـ `fieldResults` و`pageDetails` هو اللي ElArabyDev بتنتجه بالفعل. المكتب بيقرأ `saveResult` و`fieldResults` و`existingPortalData` فقط.

**قواعد القراءة في المكتب:**

| الحالة | النتيجة |
|---|---|
| `order.saveResult.ok === true` | نجاح + قراءة تحقق |
| `order.status === "skipped"` | نجاح (مسجل مسبقًا) |
| `order.status === "not-found"` | فشل: البلاغ مش موجود |
| `lastStatus.status === "save-failed"` | فشل: الحفظ لم يتأكد |
| `current === null && queueLength === 0 && lastStatus.status === "batch-done"` | انتهى التنفيذ |

**قراءة التحقق (read-back):**

```js
const readback = {
  serial:
    order?.fieldResults?.serial?.value ??
    order?.existingPortalData?.serial ??
    null,
  brand:
    order?.fieldResults?.brand?.selected ??
    order?.existingPortalData?.brand ??
    null,
  model:
    order?.fieldResults?.model?.selected ??
    order?.existingPortalData?.model ??
    null
};
```

المكتب بيقارن `readback.serial` بالـ serial المتوقع. لو مختلف → `injected` مع تحذير، مش `verified`.

---

### 4.4 `MT_ERP_STOP`

```js
{ action: "MT_ERP_STOP" }
```

الرد:

```json
{ "ok": true, "tabId": 123, "erp": { "ok": true } }
```

بيستخدم `STOP_QUEUE` الموجودة — بيوقف الطابور ويفرّغ `taskQueue` و`currentTask`.

---

## 5. أكواد الأخطاء

| الكود | المعنى | التصرف في المكتب |
|---|---|---|
| `UNAUTHORIZED` | المرسل مش إضافة MY TEAM | خطأ إعداد — راجع ID |
| `BAD_REQUEST` | رسالة بدون `action` | خطأ برمجي |
| `NO_VALID_TASKS` | مفيش مهمة صالحة | راجع `orderId` |
| `NO_ERP_TAB` | مفيش تاب للبوابة | افتح البوابة يدويًا |
| `ERP_NOT_READY` | الـ content script مش مستجيب | سجّل الدخول / انتظر التحميل |
| `ERP_TAB_TIMEOUT` | التاب أخد أكثر من 30 ثانية | راجع الشبكة/الدخول |
| `UNKNOWN_ACTION` | action غير معروف | راجع إصدار الإضافة |

---

## 6. الأمان

- `externally_connectable.ids` بيسمح لإضافة MY TEAM فقط — أي إضافة تانية هتترفض.
- الكود بيتحقق من `sender.id` مرة تانية داخل الليسنر.
- مفيش `eval` ولا تنفيذ كود من الرسالة.
- `orderId` بيتفلتر بـ regex: `^[A-Za-z0-9_-]{3,64}$`.
- `line` بحد أقصى 4000 حرف، و`data` بحد أقصى 20KB.
- أقصى 5 مهام في الرسالة الواحدة.
- مفيش صلاحيات جديدة ومفيش وصول لملفات خارجية.

---

## 7. خطة الاختبار (5 خطوات)

1. **تثبيت:** حمّل ElArabyDev المعدلة + إضافة MY TEAM من `chrome://extensions`.
2. **PING:** من service worker إضافة MY TEAM، نفّذ:
   ```js
   chrome.runtime.sendMessage("ELARABY_EXTENSION_ID", { action: "MT_PING" })
   ```
   لازم يرجع `{ ok: true, hasErpTab: ... }`.
3. **فتح البوابة:** سجّل الدخول للبوابة يدويًا، وافتح `/en-US/Orders/`.
4. **START:** ابعت `MT_ERP_START` ببلاغ تجريبي موجود فعلًا. لازم ElArabyDev تفتح البلاغ وتملأ الحقول.
5. **STATUS:** استعلم بـ `MT_ERP_STATUS` كل ثانيتين. لازم `order.saveResult.ok === true` و`order.status === "done"`، والـ serial في `existingPortalData` يطابق المتوقع.

**اختبار الفشل:** ابعت `orderId` غير موجود → لازم `order.status === "not-found"` و`lastStatus.status === "not-found"`.

---

## 8. ممنوعات (لتجنب كسر الإنتاج)

- ❌ متلمسش `registerMessageListener` أو `START_QUEUE` أو `STOP_QUEUE`.
- ❌ متضيفش صلاحيات جديدة.
- ❌ متغيّرش `selectors.json` أو منطق الـ autofill.
- ❌ متضيفش `web_accessible_resources` جديد.
- ❌ متخليش الليسنر ينفذ أي `action` غير الأربعة المذكورين.
- ❌ متستخدمش `sender.tab` كبديل عن `sender.id` في التحقق.

---

## 9. مسؤوليات إضافة MY TEAM (الوسيط)

- استقبال مهام الحقن من سيرفر المكتب (`/api/bridge/jobs`).
- إرسال `MT_ERP_START` لـ ElArabyDev.
- عمل polling لـ `MT_ERP_STATUS` كل ثانيتين.
- تحويل النتيجة لـ `injectionResult` وإرسالها للمكتب.
- إيقاف المهمة بـ `MT_ERP_STOP` لو المستخدم ضغط «إلغاء».
- **لا تحقن حقولًا بنفسها، ولا تفتح البوابة بنفسها، ولا تقرأ DOM البوابة.**

---

## 10. المطلوب من المبرمج (نسخة قصيرة)

1. افتح `manifest.json` → أضف `externally_connectable.ids` بالـ ID `jdpinnemnegniohkbkgplcnedhaiiklf`.
2. افتح `background.js` → الصق محتوى `docs/elarabydev-bridge-snippet.js` في النهاية.
3. أعد تحميل الإضافة من `chrome://extensions`.
4. ابعتلي **ID إضافة ElArabyDev** (من صفحة الإضافات) عشان أضيفه في إعدادات المكتب.
5. جرّب `MT_PING` و`MT_ERP_START` ببلاغ تجريبي، وابعتلي الرد.
