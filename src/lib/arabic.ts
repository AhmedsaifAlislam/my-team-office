const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC_INDIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

const DIGIT_MAP: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

export function normalizeDigits(input: string): string {
  return input.replace(ARABIC_INDIC_DIGITS, (d) => DIGIT_MAP[d] ?? d);
}

export function normalizeArabic(input: string): string {
  if (!input) return "";
  return normalizeDigits(input)
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ـ/g, "")
    .replace(/[“”"'`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function cleanText(input: string): string {
  return normalizeDigits(input)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function tokenize(input: string): string[] {
  return normalizeArabic(input)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1);
}

export function containsAny(haystack: string, needles: string[]): boolean {
  const h = normalizeArabic(haystack);
  return needles.some((n) => h.includes(normalizeArabic(n)));
}

export function extractPhone(text: string): string | null {
  const normalized = normalizeDigits(text)
    .replace(/\bCAS\s*\d{10,}\b/gi, " ")
    .replace(/[^\d+]/g, " ");
  const mobile = normalized.match(/(?:\+?20|0)?1[0125]\d{8}/);
  if (mobile) return mobile[0].replace(/^\+?20/, "0");
  const landline = normalized.match(/0\d{1,2}\d{7,8}/);
  return landline ? landline[0] : null;
}

export function isLikelyPhone(token: string): boolean {
  const digits = normalizeDigits(token).replace(/\D/g, "");
  return /^(?:\+?20|0)?1[0125]\d{8}$/.test(digits) || /^0\d{8,10}$/.test(digits);
}

export function formatArabicDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Cairo",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function todayKey(): string {
  const now = new Date();
  const cairo = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return cairo; // YYYY-MM-DD
}
