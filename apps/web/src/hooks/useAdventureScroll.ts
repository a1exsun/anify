import { useCallback, useLayoutEffect, useRef } from 'react';

/** Two lines of a story (28px each) are enough to see that it goes on. */
const STORY_START = 56;

/** Center each new player turn once and show its answer from the start when it ends; leave other reading to the player. */
export function useAdventureScroll({
  visible,
  ready,
  running,
  sessionId,
  latestInputId,
}: {
  visible: boolean;
  ready: boolean;
  running: boolean;
  sessionId: string | undefined;
  latestInputId: string | undefined;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLDivElement>(null);
  const responseRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef<{ sessionId: string | undefined; inputId: string | undefined } | null>(null);
  const reserveSpaceRef = useRef(false);
  const runningRef = useRef(running);
  runningRef.current = running;
  // Where this hook scrolled last. Anywhere else, the player has scrolled.
  const placedRef = useRef(0);

  const showAnswer = useCallback(() => {
    const viewport = viewportRef.current;
    const response = responseRef.current;
    if (!viewport || !response || !previousRef.current) return;
    const bottom = viewport.scrollHeight - viewport.clientHeight;
    if (Math.abs(viewport.scrollTop - Math.min(placedRef.current, bottom)) > 2) return;
    const { top } = viewport.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(viewport).paddingTop);
    const story = storyRef.current?.getBoundingClientRect();
    let start = response.getBoundingClientRect().top - top - padding;
    // On a small screen the check card alone fills the view, so the answer starts at its story there.
    if (story && story.top + Math.min(story.height, STORY_START) - top - start > viewport.clientHeight) start = story.top - top - padding;
    const end = (response.lastElementChild ?? response).getBoundingClientRect().bottom - top;
    // An answer that is on screen as a whole stays where it is.
    viewport.scrollTop += Math.min(start, Math.max(0, end - viewport.clientHeight));
    placedRef.current = viewport.scrollTop;
  }, []);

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
    if (restoreBottom || newInput) placedRef.current = viewport.scrollTop;

    // The choices take their space from the viewport after the turn.
    const observer = new ResizeObserver(() => runningRef.current ? updateSpace() : showAnswer());
    observer.observe(viewport);
    if (input) observer.observe(input);
    return () => {
      observer.disconnect();
      if (input) input.style.marginTop = '';
    };
  }, [visible, ready, sessionId, latestInputId, showAnswer]);

  useLayoutEffect(() => {
    if (!running) showAnswer();
  }, [running, showAnswer]);

  /** Earlier messages came in above, and everything moved down with the scroll position. */
  const onShift = useCallback((distance: number) => { placedRef.current += distance; }, []);

  return { viewportRef, inputRef, responseRef, storyRef, onShift };
}
