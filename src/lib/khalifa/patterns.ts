/* ====================================================================
   MY TEAM — Khalifa Pattern Recognition Engine
   تم تطويره بناءً على تحليل 1089 سجل من 26 ملف "بلاغات_" إكسل
   ==================================================================== */

// ---------------------------------------------------------------------
// 1. قوائم القيم المعروفة (من بيانات الإكسل الحقيقية)
// ---------------------------------------------------------------------

/** المناطق المعروفة في بيانات الإكسل (17 منطقة حقيقية) */
export const KNOWN_REGIONS = [
  "الاسماعيلية",
  "الاسماعيليه - فايد",
  "أبو سلطان",
  "أبو عطوه",
  "الشيخ زايد",
  "الجرد",
  "عين غصين",
  "الضبعية",
  "نفيشة",
  "فايد - سرابيوم",
  "فايد - فنارة",
  "فايد - كسفريت",
  "دعم فني",
  "بدل",
  "المنطقة", // header noise
] as const;

/** أنواع المنتجات الحقيقية */
export const KNOWN_PRODUCT_TYPES = [
  "سخانات مياه",
  "ثلاجات",
  "تكييف",
  "بوتجاز",
  "بوتجاز و مسطح و فرن",
  "غساله",
  "غساله اطباق",
  "عدد",
  "غير محدد",
] as const;

/** أنواع الخدمة */
export const KNOWN_SERVICE_TYPES = ["صيانة", "تركيب"] as const;

/** وجود شكوى */
export const KNOWN_HAS_COMPLAINT = ["نعم", "لا"] as const;

/** أكواد شكوى العميل الحقيقية (من الإكسل) */
export const KNOWN_COMPLAINT_CODES = [
  // AC - تكييف
  "AC03 - (التبريد منعدم)",
  "AC05 - (الجهاز لا يعمل)",
  "AC15 - (تركيب وتشغيل)",
  "AC18 - (تسريب مياه من الوحدة الداخليه)",
  "AC27 - (تجهيزات)",
  "AC39 - (تم الشراء من العربى)",
  "ACE1 - (E1 Care)",
  // GI - ترصيد بلاغ أرضى
  "GI00 - (ترصيد بلاغ أرضى) - تكييف",
  "GI00 - (ترصيد بلاغ أرضى) - سخانات مياه",
  "GI00 - (ترصيد بلاغ أرضى) - غساله",
  // GR - ثلاجات
  "GR01 - (لا تبرد فى الكابينه نهائيا)",
  "GR02 - (لا تجمد فى الفريزر)",
  "GR06 - (التبريد ضعيف فى الكابينه)",
  // GS - بوتجاز/مسطح
  "GS13 - (الشعلات تفصل تلقائيا)",
  // DW - غسالات
  "DW12 - (تركيب وتشغيل)",
] as const;

/** ملاحظات المكتب - نمط: رقم طويل + "بورسعيد" أو "EPOT" */
export const OFFICE_NOTES_PATTERN = /\d{9,}\s*(بورسعيد|EPOT|E P O T)/i;

/** ملاحظات الكول سنتر - نصوص عربية تصف العطل */
export const CALL_CENTER_KEYWORDS = [
  "العطل متكرر",
  "الثلاجه بتبوظ",
  "الغسالة",
  "الغساله",
  "الموديل غير معروف",
  "النار بترعش",
  "الطرد ضعيف",
  "اللوك لايقفل",
  "العطل أن برنامج",
  "العطل ان",
  "بيدي رمز",
  "المياه لا تتحرك",
  "الارقام تقلب",
  "التحربر",
  "تريد استكمال البلاغ",
] as const;

// ---------------------------------------------------------------------
// 2. Regex Patterns للتعرف على الحقول في رسائل الماسنجر
// ---------------------------------------------------------------------

/** رقم الطلب (CAS Number): CAS + 14 رقم */
export const CAS_PATTERN = /\bCAS\d{14}\b/;

/** رقم الطلب البديل: AC-XXXX-XXXXXXXXXX */
export const AC_PATTERN = /\bAC-[A-Z]{2,4}-[A-Z0-9]{8,}\b/;

/** رقم SAP: 9 أرقام */
export const SAP_PATTERN = /\b\d{9}\b/;

/** التاريخ: DD/MM/YYYY أو D/M/YYYY */
export const DATE_PATTERN = /\b(\d{1,2}\/\d{1,2}\/\d{4})\b/;

/** رقم الهاتف المصري: 01xxxxxxxxx */
export const PHONE_PATTERN = /\b01[0-9]{9}\b/;

/** كلمات مفتاحية للعنوان */
export const ADDRESS_KEYWORDS = [
  "منزل",
  "خاص",
  "شقه",
  "شقة",
  "دور",
  "بجوار",
  "شارع",
  "قرية",
  "عزبه",
  "عزبة",
  "بلوك",
  "قطعه",
  "قطعة",
  "مساكن",
  "حي",
  "التعاون",
  "الدائري",
  "العنوان",
] as const;

// ---------------------------------------------------------------------
// 3. دوال التعرف والاستخراج
// ---------------------------------------------------------------------

export interface ExtractedFields {
  casNumber?: string;
  altRequestNumber?: string;
  clientName?: string;
  region?: string;
  address?: string;
  productType?: string;
  complaint?: string;
  bookingDate?: string;
  serviceType?: string;
  hasComplaint?: string;
  sapNumber?: string;
  phone?: string;
  officeNotes?: string;
  callCenterNotes?: string;
  technician?: string;
  confidence: number; // 0-1
}

/**
 * استخراج رقم CAS من النص
 */
export function extractCASNumber(text: string): string | undefined {
  const match = text.match(CAS_PATTERN);
  return match ? match[0] : undefined;
}

/**
 * استخراج رقم طلب بديل (AC-...)
 */
export function extractAltRequestNumber(text: string): string | undefined {
  const match = text.match(AC_PATTERN);
  return match ? match[0] : undefined;
}

/**
 * استخراج رقم SAP
 */
export function extractSAPNumber(text: string): string | undefined {
  const match = text.match(SAP_PATTERN);
  // تجنب CAS numbers (14 رقم) والتواريخ
  if (match && match[0].length === 9) {
    return match[0];
  }
  return undefined;
}

/**
 * استخراج التاريخ
 */
export function extractDate(text: string): string | undefined {
  const match = text.match(DATE_PATTERN);
  return match ? match[1] : undefined;
}

/**
 * استخراج رقم هاتف
 */
export function extractPhone(text: string): string | undefined {
  const match = text.match(PHONE_PATTERN);
  return match ? match[0] : undefined;
}

/**
 * التعرف على المنطقة من النص
 */
export function extractRegion(text: string): string | undefined {
  for (const region of KNOWN_REGIONS) {
    if (text.includes(region) && region !== "المنطقة" && region !== "دعم فني" && region !== "بدل") {
      return region;
    }
  }
  return undefined;
}

/**
 * التعرف على نوع المنتج
 */
export function extractProductType(text: string): string | undefined {
  for (const product of KNOWN_PRODUCT_TYPES) {
    if (text.includes(product)) {
      return product;
    }
  }
  return undefined;
}

/**
 * التعرف على نوع الخدمة
 */
export function extractServiceType(text: string): string | undefined {
  for (const type of KNOWN_SERVICE_TYPES) {
    if (text.includes(type)) {
      return type;
    }
  }
  return undefined;
}

/**
 * التعرف على وجود شكوى
 */
export function extractHasComplaint(text: string): string | undefined {
  for (const val of KNOWN_HAS_COMPLAINT) {
    if (text.includes(val)) {
      return val;
    }
  }
  return undefined;
}

/**
 * استخراج كود شكوى العميل
 */
export function extractComplaintCode(text: string): string | undefined {
  for (const code of KNOWN_COMPLAINT_CODES) {
    if (text.includes(code)) {
      return code;
    }
  }
  // محاولة استخراج نمط عام: XXNN - (وصف)
  const genericMatch = text.match(/\b[A-Z]{2}\d{2}\s*-\s*\([^)]+\)/);
  return genericMatch ? genericMatch[0] : undefined;
}

/**
 * استخراج العنوان (نمط معقد)
 */
export function extractAddress(text: string): string | undefined {
  // البحث عن أجزاء تحتوي على كلمات مفتاحية للعنوان
  const lines = text.split(/\n|،|,/).map(s => s.trim()).filter(Boolean);
  for (const line of lines) {
    const keywordCount = ADDRESS_KEYWORDS.filter(k => line.includes(k)).length;
    if (keywordCount >= 2 && line.length > 15) {
      return line;
    }
  }
  return undefined;
}

/**
 * استخراج اسم العميل (أسماء عربية 2-4 كلمات)
 * يتم استخراجه عادةً بعد CAS number أو في بداية الرسالة
 */
export function extractClientName(text: string, casNumber?: string): string | undefined {
  // إذا كان هناك CAS، ابحث عن الاسم بعده أو قبله
  if (casNumber) {
    const casIndex = text.indexOf(casNumber);
    if (casIndex >= 0) {
      // النص بعد CAS
      const after = text.slice(casIndex + casNumber.length).trim();
      const nameMatch = after.match(/^[\u0600-\u06FF\s]{4,50}/);
      if (nameMatch) {
        const name = nameMatch[0].trim();
        // فلترة: 2-4 كلمات عربية، لا تحتوي على أرقام
        const words = name.split(/\s+/).filter(w => w.length > 1);
        if (words.length >= 2 && words.length <= 4 && !/\d/.test(name)) {
          return name;
        }
      }
    }
  }
  
  // البحث العام: سطر يحتوي على اسم عربي واضح
  const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean);
  for (const line of lines) {
    // اسم عربي: 2-4 كلمات، كل كلمة تبدأ بحرف عربي
    const nameMatch = line.match(/^([\u0600-\u06FF]{2,}\s+){1,3}[\u0600-\u06FF]{2,}$/);
    if (nameMatch && !line.includes("CAS") && !line.includes("العنوان") && !line.includes("شكوى")) {
      return nameMatch[0];
    }
  }
  return undefined;
}

/**
 * استخراج ملاحظات المكتب
 */
export function extractOfficeNotes(text: string): string | undefined {
  const match = text.match(OFFICE_NOTES_PATTERN);
  return match ? match[0] : undefined;
}

/**
 * استخراج ملاحظات الكول سنتر
 */
export function extractCallCenterNotes(text: string): string | undefined {
  for (const keyword of CALL_CENTER_KEYWORDS) {
    if (text.includes(keyword)) {
      // إرجاع الجملة التي تحتوي الكلمة
      const sentences = text.split(/[.!؟؟]/);
      for (const s of sentences) {
        if (s.includes(keyword)) return s.trim();
      }
    }
  }
  return undefined;
}

/**
 * استخراج كل الحقول من نص رسالة ماسنجر
 */
export function extractAllFields(text: string): ExtractedFields {
  const casNumber = extractCASNumber(text);
  const altRequestNumber = extractAltRequestNumber(text);
  const sapNumber = extractSAPNumber(text);
  const date = extractDate(text);
  const phone = extractPhone(text);
  const region = extractRegion(text);
  const productType = extractProductType(text);
  const serviceType = extractServiceType(text);
  const hasComplaint = extractHasComplaint(text);
  const complaint = extractComplaintCode(text);
  const address = extractAddress(text);
  const clientName = extractClientName(text, casNumber);
  const officeNotes = extractOfficeNotes(text);
  const callCenterNotes = extractCallCenterNotes(text);
  
  // حساب الثقة بناءً على عدد الحقول المستخرجة
  const fields = [
    casNumber, altRequestNumber, sapNumber, date, phone,
    region, productType, serviceType, hasComplaint, complaint,
    address, clientName, officeNotes, callCenterNotes
  ].filter(Boolean).length;
  
  const confidence = Math.min(fields / 10, 1); // max 10 حقول مهمة
  
  return {
    casNumber,
    altRequestNumber,
    clientName,
    region,
    address,
    productType,
    complaint,
    bookingDate: date,
    serviceType,
    hasComplaint,
    sapNumber,
    phone,
    officeNotes,
    callCenterNotes,
    confidence,
  };
}

/**
 * التحقق مما إذا كانت الرسالة "رسالة صيانة" صحيحة (تحتوي CAS + حقول أساسية)
 */
export function isValidMaintenanceMessage(text: string): boolean {
  const fields = extractAllFields(text);
  // يجب أن تحتوي على CAS number أو رقم طلب بديل، وعلى الأقل 3 حقول أخرى
  const hasId = !!fields.casNumber || !!fields.altRequestNumber;
  const fieldCount = [
    fields.clientName, fields.region, fields.address, fields.productType,
    fields.complaint, fields.bookingDate, fields.serviceType, fields.sapNumber
  ].filter(Boolean).length;
  
  return hasId && fieldCount >= 3 && fields.confidence >= 0.3;
}

/**
 * توحيد النص (تنظيف للمساعدة في المطابقة)
 */
export function normalizeText(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/[،،]/g, ",")
    .replace(/[؛;]/g, ";")
    .trim();
}

export default {
  extractAllFields,
  extractCASNumber,
  extractAltRequestNumber,
  extractSAPNumber,
  extractDate,
  extractPhone,
  extractRegion,
  extractProductType,
  extractServiceType,
  extractHasComplaint,
  extractComplaintCode,
  extractAddress,
  extractClientName,
  extractOfficeNotes,
  extractCallCenterNotes,
  isValidMaintenanceMessage,
  normalizeText,
  KNOWN_REGIONS,
  KNOWN_PRODUCT_TYPES,
  KNOWN_SERVICE_TYPES,
  KNOWN_HAS_COMPLAINT,
  KNOWN_COMPLAINT_CODES,
};