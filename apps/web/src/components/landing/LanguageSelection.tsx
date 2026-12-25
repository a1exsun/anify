import { AlertTriangle, ChevronLeft, Globe } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { useAppI18n } from "@/i18n/useAppI18n";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import type { Language } from "@/stores/settingsStore";

interface LanguageSelectionProps {
  onComplete: (language: Language) => void;
}

type Phase = "select" | "confirm";

export function LanguageSelection({ onComplete }: LanguageSelectionProps) {
  const { t, setLanguage } = useAppI18n();
  const [selected, setSelected] = useState<Language | null>(null);
  const [phase, setPhase] = useState<Phase>("select");
  const languageOptions: { value: Language; label: string; native: string }[] = [
    {
      value: "en",
      label: t("landing.languageSelection.options.en.label"),
      native: t("landing.languageSelection.options.en.native"),
    },
    {
      value: "zh",
      label: t("landing.languageSelection.options.zh.label"),
      native: t("landing.languageSelection.options.zh.native"),
    },
  ];

  const handleSelect = (lang: Language) => {
    setSelected(lang);
    void setLanguage(lang);
    window.setTimeout(() => setPhase("confirm"), 400);
  };

  const handleBack = () => {
    setPhase("select");
    setSelected(null);
  };

  const handleConfirm = () => {
    if (selected) {
      onComplete(selected);
    }
  };

  const selectedOption = languageOptions.find((language) => language.value === selected);

  return (
    <AnimatePresence mode="wait">
      {phase === "select" && (
        <motion.div
          key="select"
          className="flex flex-col items-center justify-center gap-6 w-full"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.4 }}
        >
          <div className="text-center w-full">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.3, type: "spring", stiffness: 200 }}
              className="mb-4"
            >
              <Globe
                size={48}
                className="mx-auto text-violet-400"
                style={{
                  filter:
                    "drop-shadow(0 0 8px rgba(139, 92, 246, 0.8)) drop-shadow(0 0 16px rgba(139, 92, 246, 0.4))",
                }}
              />
            </motion.div>
            <h2
              className="text-2xl font-bold text-white mb-2"
              style={{
                fontFamily: "Georgia, serif",
                textShadow: "0 2px 8px rgba(0,0,0,0.5)",
              }}
            >
              {t("landing.languageSelection.title")}
            </h2>
            <p className="text-white/60 text-base">
              {t("landing.languageSelection.description")}
            </p>
          </div>

          <div className="w-full flex flex-col gap-2">
            {languageOptions.map((language, index) => (
              <motion.button
                type="button"
                className="w-full cursor-pointer text-left"
                onClick={() => handleSelect(language.value)}
                key={language.value}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.4 + index * 0.06, duration: 0.3 }}
              >
                <LiquidGlass
                  padding="12px 20px"
                  cornerRadius={16}
                  displacementScale={40}
                  aberrationIntensity={1}
                  fullWidth
                  backgroundColor={
                    selected === language.value
                      ? "rgba(255, 255, 255, 0.15)"
                      : "rgba(255, 255, 255, 0.06)"
                  }
                >
                  <div className="w-full flex items-center justify-between">
                    <span className="text-white font-medium text-base">{language.native}</span>
                    <span className="text-white/40 text-base">{language.label}</span>
                  </div>
                </LiquidGlass>
              </motion.button>
            ))}
          </div>
        </motion.div>
      )}

      {phase === "confirm" && selectedOption && (
        <motion.div
          key="confirm"
          className="flex flex-col items-center justify-center gap-6 w-full"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.4 }}
        >
          <div className="text-center w-full">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 200 }}
              className="mb-4"
            >
              <Globe
                size={48}
                className="mx-auto text-violet-400"
                style={{
                  filter:
                    "drop-shadow(0 0 8px rgba(139, 92, 246, 0.8)) drop-shadow(0 0 16px rgba(139, 92, 246, 0.4))",
                }}
              />
            </motion.div>
            <h2
              className="text-2xl font-bold text-white mb-2"
              style={{
                fontFamily: "Georgia, serif",
                textShadow: "0 2px 8px rgba(0,0,0,0.5)",
              }}
            >
              {selectedOption.native}
            </h2>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.3 }}
            className="w-full"
          >
            <LiquidGlass
              padding="16px"
              cornerRadius={16}
              displacementScale={40}
              aberrationIntensity={1}
              fullWidth
              backgroundColor="rgba(251, 191, 36, 0.1)"
            >
              <div className="flex gap-3">
                <AlertTriangle
                  size={20}
                  className="text-amber-400 flex-shrink-0 mt-0.5"
                />
                <div className="text-base leading-relaxed">
                  <p className="text-amber-200/90">
                    {t("landing.languageSelection.impactPrimary")}
                  </p>
                  <p className="text-amber-200/50 mt-2">
                    {t("landing.languageSelection.impactSecondary")}
                  </p>
                </div>
              </div>
            </LiquidGlass>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4, duration: 0.3 }}
            className="w-full flex flex-col gap-3"
          >
            <button type="button" onClick={handleConfirm} className="w-full cursor-pointer">
              <LiquidGlass
                padding="16px 20px"
                cornerRadius={24}
                displacementScale={40}
                aberrationIntensity={1}
                fullWidth
              >
                <span
                  className="text-white font-semibold text-lg"
                  style={{ fontFamily: "Georgia, serif" }}
                >
                  {t("landing.languageSelection.confirm")}
                </span>
              </LiquidGlass>
            </button>

            <button
              type="button"
              onClick={handleBack}
              className="flex items-center justify-center gap-1 text-white/40 hover:text-white/60 text-base transition-colors py-2"
            >
              <ChevronLeft size={16} />
              {t("landing.languageSelection.chooseAnother")}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
