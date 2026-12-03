import React from 'react';

interface FormattedMessageProps {
  content: string;
  className?: string;
}

/** Render inline markdown (bold, italic, inline code) without leaking symbols. */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*)/g);

  return tokens.map((token, i) => {
    const key = `${keyPrefix}-i${i}`;

    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={key} className="font-bold text-fg-primary">
          {token.slice(2, -2)}
        </strong>
      );
    }

    if (token.startsWith('__') && token.endsWith('__') && token.length > 4) {
      return (
        <strong key={key} className="font-bold text-fg-primary">
          {token.slice(2, -2)}
        </strong>
      );
    }

    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-bg-primary/70 px-1 py-0.5 font-mono text-[0.9em] text-brand-primary"
          dir="ltr"
        >
          {token.slice(1, -1)}
        </code>
      );
    }

    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }

    return <React.Fragment key={key}>{token}</React.Fragment>;
  });
}

export function FormattedMessage({ content, className = '' }: FormattedMessageProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];

  let listBuffer: string[] = [];
  const flushList = () => {
    if (!listBuffer.length) return;
    const items = listBuffer;
    listBuffer = [];
    blocks.push(
      <ul key={`ul-${blocks.length}`} className="my-1 list-disc space-y-1 pr-5">
        {items.map((item, i) => (
          <li key={i}>{renderInline(item, `li-${blocks.length}-${i}`)}</li>
        ))}
      </ul>,
    );
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();

    // Horizontal rule
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushList();
      blocks.push(<hr key={`hr-${index}`} className="my-2 border-border-primary" />);
      return;
    }

    // Bullet list item (-, *, •)
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullet) {
      listBuffer.push(bullet[1]);
      return;
    }

    flushList();

    // Headings (#, ##, ...)
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      blocks.push(
        <p key={`h-${index}`} className="mt-2 mb-1 font-bold text-fg-primary">
          {renderInline(heading[1], `h-${index}`)}
        </p>,
      );
      return;
    }

    // Blockquote (>)
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      blocks.push(
        <blockquote
          key={`q-${index}`}
          className="my-1 border-r-2 border-brand-primary/60 pr-3 text-fg-secondary"
        >
          {renderInline(quote[1], `q-${index}`)}
        </blockquote>,
      );
      return;
    }

    // Empty line -> spacing
    if (!line.trim()) {
      blocks.push(<div key={`sp-${index}`} className="h-2" />);
      return;
    }

    // Regular paragraph line
    blocks.push(
      <p key={`p-${index}`} className="whitespace-pre-wrap">
        {renderInline(line, `p-${index}`)}
      </p>,
    );
  });

  flushList();

  return <div className={`leading-relaxed ${className}`}>{blocks}</div>;
}
