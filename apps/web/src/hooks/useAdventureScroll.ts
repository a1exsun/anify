import { useLayoutEffect, useRef } from 'react';

/** Center each new player turn once; leave subsequent reading to the player. */
export function useAdventureScroll({
  visible,
  ready,
  sessionId,
  latestInputId,
}: {
  visible: boolean;
  ready: boolean;
  sessionId: string | undefined;
  latestInputId: number | undefined;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLDivElement>(null);
  const responseRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef<{ sessionId: string | undefined; inputId: number | undefined } | null>(null);
  const reserveSpaceRef = useRef(false);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const input = inputRef.current;
    const response = responseRef.current;
    if (!visible || !ready || !viewport) {
      previousRef.current = null;
      reserveSpaceRef.current = false;
      return;
    }

    const previous = previousRef.current;
    const restoreBottom = !previous || previous.sessionId !== sessionId;
    const newInput = !restoreBottom && latestInputId !== undefined && latestInputId !== previous.inputId;
    if (restoreBottom) reserveSpaceRef.current = false;
    if (newInput) reserveSpaceRef.current = true;
    previousRef.current = { sessionId, inputId: latestInputId };

    const updateSpace = () => {
      if (!response) return;
      // The response replaces this space as it grows, including after completion.
      const style = getComputedStyle(viewport);
      response.style.minHeight = reserveSpaceRef.current && input
        ? `${Math.max(0, viewport.clientHeight / 2 - input.offsetHeight / 2 - parseFloat(style.rowGap) - parseFloat(style.paddingBottom))}px`
        : '';
      if (reserveSpaceRef.current && input) {
        // Short histories also need enough space above the input to center it.
        const naturalCenter = input.getBoundingClientRect().top - viewport.getBoundingClientRect().top
          + viewport.scrollTop + input.offsetHeight / 2 - parseFloat(getComputedStyle(input).marginTop);
        input.style.marginTop = `${Math.max(0, viewport.clientHeight / 2 - naturalCenter)}px`;
      }
    };
    updateSpace();
    if (restoreBottom) {
      viewport.scrollTop = viewport.scrollHeight;
    } else if (newInput && input) {
      viewport.scrollTop += input.getBoundingClientRect().top - viewport.getBoundingClientRect().top
        + input.offsetHeight / 2 - viewport.clientHeight / 2;
    }

    const observer = new ResizeObserver(updateSpace);
    observer.observe(viewport);
    if (input) observer.observe(input);
    return () => {
      observer.disconnect();
      if (input) input.style.marginTop = '';
    };
  }, [visible, ready, sessionId, latestInputId]);

  return { viewportRef, inputRef, responseRef };
}
