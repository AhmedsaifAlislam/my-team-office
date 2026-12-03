"use client";

import { cleanMarkdownArtifacts } from "@/lib/chat/cleanMarkdown";

interface CleanChatTextProps {
  children: string;
  className?: string;
}

export function CleanChatText({ children, className = "" }: CleanChatTextProps) {
  const cleanText = cleanMarkdownArtifacts(children);
  
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {cleanText}
    </p>
  );
}