import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format date for Arabic locale
 */
export function formatDateAr(date: Date | string, options?: Intl.DateTimeFormatOptions): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...options,
  });
}

/**
 * Format time for Arabic locale
 */
export function formatTimeAr(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Format datetime for Arabic locale
 */
export function formatDateTimeAr(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return `${formatDateAr(d)} ${formatTimeAr(d)}`;
}

/**
 * Safe date/time formatting for event logs — avoids Intl.DateTimeFormat "timeStyle" errors
 * when locale/options combos are invalid. Returns formatted Arabic date+time or fallback.
 */
export function formatEventDateTime(isoString?: string | null): string {
  if (!isoString) return 'الآن';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return 'الآن';

  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

/**
 * Truncate text with ellipsis
 */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + "...";
}

/**
 * Generate unique ID
 */
export function generateId(prefix = ""): string {
  return `${prefix}${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: NodeJS.Timeout | null = null;
  return (...args: Parameters<T>) => {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Throttle function
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  fn: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

/**
 * Deep clone object
 */
export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Check if object is empty
 */
export function isEmpty(obj: Record<string, unknown>): boolean {
  return Object.keys(obj).length === 0;
}

/**
 * Get nested value from object using dot notation
 */
export function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce((current: unknown, key: string) => {
    if (current && typeof current === "object" && key in current) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

/**
 * Format bytes to human readable
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

/**
 * Format number with Arabic locale
 */
export function formatNumberAr(num: number): string {
  return num.toLocaleString("ar-EG");
}

/**
 * Sleep/delay utility
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry function with exponential backoff
 */
export async function retry<T>(
  fn: () => Promise<T>,
  retries = 3,
  baseDelay = 1000
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (retries === 0) throw error;
    await sleep(baseDelay);
    return retry(fn, retries - 1, baseDelay * 2);
  }
}

/**
 * Safe JSON parse
 */
export function safeJsonParse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

/**
 * Classnames for status colors
 */
export const statusColors = {
  success: "text-status-success-fg bg-status-success-bg border-status-success-border",
  warning: "text-status-warning-fg bg-status-warning-bg border-status-warning-border",
  error: "text-status-error-fg bg-status-error-bg border-status-error-border",
  info: "text-status-info-fg bg-status-info-bg border-status-info-border",
  processing: "text-status-processing-fg bg-status-processing-bg border-status-processing-border",
  default: "text-fg-secondary bg-bg-tertiary border-border-primary",
} as const;

/**
 * Get status color class
 */
export function getStatusColor(status: string): string {
  const statusMap: Record<string, keyof typeof statusColors> = {
    verified: "success",
    approved: "success",
    processed: "success",
    done: "success",
    injected: "success",
    injecting: "processing",
    claimed: "processing",
    processing: "processing",
    needs_review: "warning",
    pending: "warning",
    draft: "warning",
    failed: "error",
    rejected: "error",
    new: "info",
    low: "default",
    medium: "warning",
    high: "error",
    critical: "error",
    idle: "default",
    working: "processing",
    waiting: "warning",
    meeting: "info",
    offline: "default",
  };
  return statusColors[statusMap[status] || "default"];
}