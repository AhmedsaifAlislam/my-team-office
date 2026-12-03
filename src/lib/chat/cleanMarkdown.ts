/**
 * Cleans markdown artifacts from text for clean display in chat
 * Removes raw markdown symbols like *, `, >, #, etc. while preserving readable text
 */
export function cleanMarkdownArtifacts(text: string): string {
  if (!text) return "";
  
  return text
    // Remove code block markers (```language or ```)
    .replace(/```[\w]*\n?/g, "")
    // Remove inline code markers (`text`)
    .replace(/`([^`]+)`/g, "$1")
    // Remove bold markers (**text** or __text__)
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    // Remove italic markers (*text* or _text_)
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    // Remove strikethrough (~~text~~)
    .replace(/~~([^~]+)~~/g, "$1")
    // Remove blockquote markers (> text)
    .replace(/^>\s*/gm, "")
    // Remove header markers (# ## ###)
    .replace(/^#{1,6}\s+/gm, "")
    // Remove horizontal rules (--- or ***)
    .replace(/^[-*]{3,}$/gm, "")
    // Remove link syntax but keep text [text](url) -> text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Remove image syntax ![alt](url)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "")
    // Remove list markers (-, *, +) at start of lines
    .replace(/^[\s]*[-*+]\s+/gm, "")
    // Remove numbered list markers (1. 2. etc.)
    .replace(/^[\s]*\d+\.\s+/gm, "")
    // Clean up multiple consecutive newlines
    .replace(/\n{3,}/g, "\n\n")
    // Trim
    .trim();
}