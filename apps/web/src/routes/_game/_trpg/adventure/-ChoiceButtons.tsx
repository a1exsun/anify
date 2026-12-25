import { AnimatePresence, motion } from "motion/react";

interface ChoiceButtonsProps {
  choices: string[];
  isLoading: boolean;
  onChoice: (index: number) => void;
  getChoiceTestId?: (choice: string, index: number) => string | undefined;
}

export function ChoiceButtons({ choices, isLoading, onChoice, getChoiceTestId }: ChoiceButtonsProps) {
  if (choices.length === 0) return null;

  const displayChoices = choices.map(c => {
    if (typeof c === 'string') return c;
    if (c && typeof c === 'object' && 'text' in c) return String((c as any).text);
    if (c && typeof c === 'object' && 'content' in c) return String((c as any).content);
    if (c && typeof c === 'object' && 'label' in c) return String((c as any).label);
    return JSON.stringify(c);
  });

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={displayChoices.join(",")}
        className="flex w-full flex-col gap-1.5"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
      >
        {displayChoices.map((choice, idx) => (
          <button
            key={`${idx}-${choice}`}
            className="min-h-[42px] w-full rounded-2xl bg-black/35 px-4 py-2 text-left text-base font-medium text-zinc-100 shadow-[0_10px_24px_rgba(0,0,0,0.18)] transition duration-150 hover:bg-black/45 active:scale-[0.985] active:bg-black/55 disabled:cursor-not-allowed disabled:bg-black/20 disabled:text-zinc-500"
            data-testid={getChoiceTestId?.(choice, idx) ?? `adventure-choice-${idx}`}
            disabled={isLoading}
            onClick={() => onChoice(idx)}
            type="button"
          >
            {choice}
          </button>
        ))}
      </motion.div>
    </AnimatePresence>
  );
}
