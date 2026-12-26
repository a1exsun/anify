import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { AdventureRefusalNotice } from '@/adventure-entry/AdventureRefusalNotice';
import { useRefusalNotice } from '@/adventure-entry/refusal-notice';
import { GlobalRequestErrorBubble } from '@/components/GlobalRequestErrorBubble';
import { useAuth } from '@/contexts/AuthContext';
import { useGlobalRequestErrorStore } from '@/stores/globalRequestErrorStore';

/** A closed message fades at once, but its close button keeps its place for 0.6s, so a second press there hits nothing else. */
function Notice({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.div
      animate={{ opacity: 1 }}
      className="pointer-events-auto w-full max-w-2xl shrink-0"
      exit={{ opacity: [1, 0, 0], transition: { duration: 0.6, times: [0, 0.25, 1] } }}
      initial={false}
    >
      {/* The wrapper absorbs repeat taps without letting the fading controls fire again. */}
      <div inert={!present}>{children}</div>
    </motion.div>
  );
}

/**
 * Both messages in one column over the page, so neither covers the other. With `scrollAway`, a wheel or swipe
 * anywhere moves them off the page, which itself stays where it is.
 */
export function AppNotices({ children, scrollAway }: { children: ReactNode; scrollAway: boolean }) {
  const { user } = useAuth();
  const refusal = useRefusalNotice((state) => (state.notice?.uid === user?.uid ? state.notice : null)) ?? null;
  const error = useGlobalRequestErrorStore((state) => state.notice);
  const frameRef = useRef<HTMLDivElement>(null);
  // Stays true until the last message has left, so nothing moves under a second press.
  const [open, setOpen] = useState(false);
  if (!open && (refusal || error)) setOpen(true);

  // A new message must be seen, but the same error again must not cover the page each time.
  const fingerprint = error?.fingerprint;
  useLayoutEffect(() => { if (refusal) frameRef.current!.scrollTop = 0; }, [refusal]);
  useLayoutEffect(() => { if (fingerprint) frameRef.current!.scrollTop = 0; }, [fingerprint]);

  return (
    <div ref={frameRef} className={`notice-frame ${scrollAway && open ? 'notice-frame--scroll' : ''}`}>
      {children}
      <div className="notice-column pointer-events-none fixed inset-x-0 top-3 z-[10001] flex flex-col items-center gap-2 px-3 md:top-4 md:px-6">
        <AnimatePresence onExitComplete={() => { if (!refusal && !error) setOpen(false); }}>
          {refusal && <Notice key="refusal"><AdventureRefusalNotice reason={refusal} /></Notice>}
          {/* Its own key, so a second press on the closed reason does not close the retry that comes back. */}
          {error && <Notice key={error.retry ? 'retry' : 'error'}><GlobalRequestErrorBubble notice={error} /></Notice>}
        </AnimatePresence>
      </div>
    </div>
  );
}
