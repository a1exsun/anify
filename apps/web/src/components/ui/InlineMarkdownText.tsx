import { Fragment } from "react";

interface InlineMarkdownTextProps {
  text: string;
}

const INLINE_MARKDOWN_PATTERN = /(\*\*\*[^*]+?\*\*\*|\*\*[^*]+?\*\*|\*[^*]+?\*)/g;

function renderToken(token: string, key: string) {
  if (token.startsWith("***") && token.endsWith("***")) {
    const content = token.slice(3, -3);
    return (
      <strong key={key} className="font-semibold">
        <em className="italic">{content}</em>
      </strong>
    );
  }

  if (token.startsWith("**") && token.endsWith("**")) {
    return (
      <strong key={key} className="font-semibold">
        {token.slice(2, -2)}
      </strong>
    );
  }

  if (token.startsWith("*") && token.endsWith("*")) {
    return (
      <em key={key} className="italic">
        {token.slice(1, -1)}
      </em>
    );
  }

  return <Fragment key={key}>{token}</Fragment>;
}

export function InlineMarkdownText({ text }: InlineMarkdownTextProps) {
  const tokens = text.split(INLINE_MARKDOWN_PATTERN).filter(Boolean);

  return (
    <>
      {tokens.map((token, index) => renderToken(token, `${index}-${token}`))}
    </>
  );
}
