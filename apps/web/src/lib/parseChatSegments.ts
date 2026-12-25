/**
 * Split home companion chat text into ordered segments.
 * Square-bracketed content becomes narrative. Everything else becomes dialogue.
 */

type ChatSegmentType = "narrative" | "dialogue";

export interface ChatSegment {
  type: ChatSegmentType;
  text: string;
}

interface MatchInfo {
  index: number;
  endIndex: number;
  text: string;
}

const ACTION_PATTERN = /\[([^\]]+)\]/g;

/** Find square-bracket action spans and sort them by position. */
function collectMatches(content: string): MatchInfo[] {
  const list: MatchInfo[] = [];

  const re = new RegExp(
    ACTION_PATTERN.source,
    ACTION_PATTERN.flags.includes("g") ? ACTION_PATTERN.flags : `${ACTION_PATTERN.flags}g`
  );

  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    const text = (m[1] ?? "").trim();
    if (!text) continue;
    list.push({
      index: m.index,
      endIndex: m.index + m[0].length,
      text,
    });
  }

  list.sort((a, b) => a.index - b.index || a.endIndex - b.endIndex);
  return list;
}

/** Find the first unmatched opening square bracket in the trailing text. */
function findTrailingOpenActionStart(content: string, fromIndex: number): number | null {
  const segment = content.slice(fromIndex);
  const squareOpen = segment.indexOf("[", segment.lastIndexOf("]") + 1);
  return squareOpen < 0 ? null : fromIndex + squareOpen;
}

/**
 * Split content into ordered segments. Square-bracket spans = narrative, gaps = dialogue.
 * An action that is still open stays hidden while the reply streams, and shows as it is once the reply has ended.
 */
export function parseChatContent(content: string, streaming: boolean): ChatSegment[] {
  const matches = collectMatches(content);
  const segments: ChatSegment[] = [];
  let lastEnd = 0;

  for (const m of matches) {
    const gap = content.slice(lastEnd, m.index).trim();
    if (gap) {
      segments.push({ type: "dialogue", text: gap });
    }
    segments.push({ type: "narrative", text: m.text });
    lastEnd = m.endIndex;
  }

  const openActionStart = streaming ? findTrailingOpenActionStart(content, lastEnd) : null;
  const tail = content.slice(lastEnd, openActionStart ?? undefined).trim();
  if (tail) {
    segments.push({ type: "dialogue", text: tail });
  }

  return segments;
}
