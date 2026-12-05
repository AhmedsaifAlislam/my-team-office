# MY TEAM — غرفة عمليات السلطان

مكتب افتراضي ثنائي الأبعاد يدير خط تشغيل خدمة العملاء من Messenger إلى ERP، بوكيلين فقط:

| الوكيل | الدور | الصلاحيات |
|---|---|---|
| **نور** | مديرة العمليات / Chief of Staff | قراءة الـ Inbox، إنشاء مهام، تنسيق، ملخص يومي. لا تعتمد ولا تحقن. |
| **سامي** | مساعد تشغيل السلطان | استخراج الطلبات، تجهيز بطاقة الطلب، طلب تحليل الصيانة، تجهيز Payload الحقن. |

**مبدأ التصميم:** المكتب لا يحقن ERP بنفسه. إضافة `MY TEAM` وسيط فقط، وإضافة **العربي ديف** هي المنفّذ. QA بوابة موافقة بشرية، وليست وكيلًا ثالثًا.

## خارطة الطريق الهندسية

الخطة التنفيذية الرئيسية موجودة في [`.planning/ROADMAP.md`](.planning/ROADMAP.md)، وتشمل المراحل العشر، الاعتماديات، سجل العيوب المكتشفة، معايير القبول، وحملة الاختبارات النهائية المؤجلة. هذا هو المرجع الأعلى لمتابعة التنفيذ؛ أما وثائق P0 وP1 التفصيلية فتظل مراجع تقنية مساندة.

---

## 1. التشغيل السريع

```bash
npm install
cp .env.example .env.local   # اختياري: أضف مفاتيح النماذج
npm run dev
```

افتح `http://localhost:3000`.

- ترتيب النماذج: **FreeLLMAPI → Gemini → Ollama → mock**. يعمل بدون أي مفتاح، لكن التحليل يكون وهميًا في وضع `mock`.
- قاعدة البيانات: `data/office.db` (تُنشأ وتُزرع تلقائيًا).
- يوجد عنصر تجريبي في الـ Inbox يحمل رقم بلاغ `CAS` — اضغط **استخراج الطلبات** لتجربة الخط كاملًا.

### FreeLLMAPI (الموصى به)

إذا كان FreeLLMAPI يعمل محليًا على `http://127.0.0.1:31415/v1`، أضف في `.env.local`:

```env
FREELLM_BASE_URL=http://127.0.0.1:31415/v1
FREELLM_API_KEY=freellmapi-...
FREELLM_MODEL=free-router
```

- شغّل FreeLLMAPI أولًا على المنفذ `31415`، ثم أعد تشغيل المكتب أو حدّث الصفحة.

- المكتب يستخدمه كأولوية أولى، وإذا فشل ينتقل تلقائيًا إلى Gemini ثم Ollama ثم mock.
- الموديلات المختبرة للعربية: `free-router` (الافتراضي) و`llama-3.3-70b` و`gemini-3.5-flash` و`mistral-small-3.2-24b`.
- لفحص موديل قبل اعتماده: `FREELLM_API_KEY=... node scripts/test-freellm.mjs <model>`.
- حالة النموذج تظهر في تذييل المكتب وفي «غرفة القيادة».

---

## 2. خط التشغيل

```
Messenger (لصق / رفع صور / زر التقاط)
        ↓
Inbox  →  استخراج (قواعد + LLM)  →  بطاقة طلب + ثقة + نواقص + تعارضات
        ↓
تحليل صورة الملصق (اختياري) → تطبيق «مساعد الصيانة الذكي» عبر postMessage
        ↓
موافقة بشرية (QA Gate)
        ↓
مهمة جسر erp_inject
        ↓
إضافة MY TEAM → chrome.runtime.sendMessageExternal → إضافة العربي ديف
        ↓
START_QUEUE → حقن في بوابة العربي ديف → قراءة النتيجة
        ↓
تحديث الطلب: injected / verified / failed + سجل + ذاكرة
```

### قواعد صارمة مطبقة

- لا حقن بدون: `erpOrderId` (CAS) + سيريال + ماركة + موديل + حالة `approved`.
- لا اعتماد تلقائي عند وجود تعارض أو نقص في حقول حرجة أو ثقة أقل من `AUTO_APPROVE_CONFIDENCE`.
- التحقق بعد الحقن يقارن السيريال المقروء من ERP بالسيريال المتوقع.
- فشل الحقن يفتح موافقة عالية الخطورة ويكتب تصحيحًا في ذاكرة سامي.
- الوكلاء لا يرسلون رسائل خارجية ولا يغيّرون حالة نهائية بدون موافقة.

### الذاكرة

- **Case memory:** ملخص كل طلب (CAS، العميل، الجهاز، الثقة).
- **Corrections:** أخطاء الحقن واختلاف السيريال.
- **SOPs:** 4 إجراءات تشغيل مزروعة عند أول تشغيل (حقن، تعارض، ملصقات، ملخص).
- **Reflection:** ملخص يومي + انعكاس أسبوعي (زر «أسبوعي» في غرفة القيادة).

---

## 3. المتغيرات البيئية

| المتغير | الافتراضي | الوظيفة |
|---|---|---|
| `DATABASE_URL` | `file:./data/office.db` | قاعدة البيانات الأساسية التي يستخدمها التطبيق (ملف محلي أو libSQL URL) |
| `DATABASE_PATH` | `./data/office.db` | مصدر SQLite القديم للقراءة أثناء نسخ البيانات؛ لا يُكتب فيه |
| `DATABASE_BACKUP_CONFIRMED` | `false` | تأكيد وجود نسخة احتياطية عند ترحيل قاعدة بعيدة |
| `OWNER_PASSWORD` | مطلوب، بلا قيمة افتراضية | كلمة مرور دخول المالك (12 حرفًا على الأقل) |
| `SESSION_SECRET` | مطلوب في Production | سر توقيع JWT بطول 32 حرفًا على الأقل؛ التطوير يستخدم سرًا محليًا مخصصًا |
| `ALLOW_PRODUCTION_MIGRATIONS` | `false` | موافقة صريحة لتشغيل migrations في بيئة Production |
| `BRIDGE_TOKEN` | يُولّد ويُحفظ في DB | مصادقة كل طلبات الجسر |
| `FREELLM_BASE_URL` | `http://127.0.0.1:31415/v1` | FreeLLMAPI (أولوية أولى) |
| `FREELLM_API_KEY` | — | مفتاح FreeLLMAPI الموحّد |
| `FREELLM_MODEL` | `free-router` | موديل FreeLLMAPI |
| `GEMINI_API_KEY` | — | Gemini (بديل ثانٍ) |
| `GEMINI_MODEL` | `gemini-2.0-flash` | موديل Gemini |
| `OLLAMA_URL` | `http://localhost:11434` | Ollama المحلي |
| `OLLAMA_MODEL` | `qwen2.5:7b` | موديل Ollama |
| `LLM_MOCK` | `false` | إجبار الوضع الوهمي |
| `AUTO_APPROVE_CONFIDENCE` | `0.85` | حد الاعتماد التلقائي |
| `SEED_DEMO` | `true` | زرع عنصر تجريبي في الـ Inbox |
| `OFFICE_URL` | `http://localhost:3000` | عنوان المكتب |

---

## 4. إضافة المتصفح (الجسر)

المجلد: `extension/`

- **معرف ثابت:** `jdpinnemnegniohkbkgplcnedhaiiklf` (مثبت عبر `key` في المانيفست).
- الصلاحيات: `storage`, `alarms` فقط. لا وصول لـ ERP.
- الملفات:
  - `manifest.json`
  - `background.js` — الاقتراع على المكتب، عميل العربي ديف، تمرير طلبات الصيانة.
  - `content/messenger.js` — زر «التقاط إلى المكتب» (لا يقرأ شيئًا قبل الضغط).
  - `content/maintenance.js` — جسر `postMessage` مع تطبيق الصيانة.

### التركيب

1. `chrome://extensions` → **وضع المطور** → **تحميل غير مضغوط** → اختر مجلد `extension`.
2. افتح المكتب → **غرفة القيادة → جسر** → اضغط **فحص** للتأكد من الاتصال.
3. الصق **معرف إضافة العربي ديف** (32 حرفًا) → **حفظ ومزامنة**.
4. ثبّت إضافة العربي ديف بعد تطبيق التعديلين المذكورين في `docs/elarabydev-bridge.md`:
   - `manifest.json`: إضافة `externally_connectable.ids`.
   - `background.js`: إضافة كتلة الجسر (`docs/elarabydev-bridge-snippet.js`).

> لا تُعدّل إضافة العربي ديف من هنا مباشرة. سلّم الملفين لمبرمجها.

---

## 5. جسر تطبيق الصيانة

التطبيق يحتاج إضافة ليسنر `postMessage` واحد فقط. العقد الكامل والكود الجاهز في:

- `docs/maintenance-app-bridge.md`

المكتب يرسل `MT_ANALYZE_REQUEST`، والتطبيق يرد بـ `MT_ACCEPTED` ثم `MT_ANALYZE_RESULT`.

---

## 6. واجهة المكتب

| المنطقة | الوظيفة |
|---|---|
| **المكتب 2D** | مكتبان + مؤشرات حالة + طابور كل وكيل. اضغط أي مكتب لفتح محادثته. |
| **غرفة القيادة** | ملخص يومي، إحصاءات، حالة النماذج، إعداد الجسر، حدود الفريق. |
| **Inbox** | لصق رسائل، رفع صور ملصقات، معالجة فردية أو جماعية. |
| **خط الطلبات** | قائمة الطلبات + Inspector كامل + Payload + نتيجة الحقن + تبويب الموافقات. |
| **غرفة المحادثة** | فريق / DM مع نور أو سامي. |

---

## 7. واجهات API

| المسار | الوظيفة |
|---|---|
| `GET /api/state` | حالة المكتب الكاملة |
| `GET/POST /api/inbox` | قراءة/إضافة رسائل |
| `POST /api/process` | استخراج الطلبات (`itemId` اختياري) |
| `POST /api/approvals/:id` | اعتماد/رفض |
| `POST /api/inject` | تجهيز مهمة حقن |
| `POST /api/chat` | محادثة وكيل |
| `POST /api/brief` | ملخص يومي |
| `POST /api/reflection` | انعكاس أسبوعي |
| `GET /api/health` | حالة النماذج |
| `GET/POST /api/settings` | معرف العربي ديف |
| `GET /api/bridge/config` | Bootstrap للإضافة (توكن + معرف) |
| `GET /api/bridge/jobs` | مهام الجسر المعلقة (يتطلب `x-bridge-token`) |
| `POST /api/bridge/jobs/:id/claim` | سحب مهمة |
| `POST /api/bridge/jobs/:id/result` | إرجاع النتيجة |

---

## 8. البنية

```
src/
  app/                 # Next.js App Router + API routes
  components/
    OfficeApp.tsx      # الهيكل العام + polling + toasts
    office/            # المكتب 2D + PixelAgent
    panels/            # Inbox / Orders / Chat / Brief
    ui/                # عناصر بكسل مشتركة
  lib/
    db/                # SQLite schema + migrations + queries
    pipeline/          # extract + process
    agents/            # personas + chat runtime
    llm.ts             # FreeLLM → Gemini → Ollama → mock
    arabic.ts          # تطبيع عربي
extension/             # إضافة الجسر (وسيط فقط)
docs/                  # عقود الجسر مع العربي ديف وتطبيق الصيانة
scripts/               # اختبارات استخراج سريعة
```

---

## 9. اختبارات سريعة

```bash
npm run typecheck
npm run build
npx tsx scripts/test-extract.ts
node --check extension/background.js
FREELLM_API_KEY=... node scripts/test-freellm.mjs free-router
FREELLM_API_KEY=... FREELLM_MODEL=free-router npx tsx scripts/test-llm-extract.ts
```

---

## 10. خارج النطاق حاليًا

3D، اجتماعات صوتية، Bland AI، وكلاء HR/Security/CFO، n8n، knowledge graph، قراءة ERP من المكتب مباشرة.


## Runtime Operations

See [Runtime Queue Operations](.planning/RUNTIME.md) for job states, worker hosting modes, operations endpoints, and migration gates.
