import { Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useAppI18n } from "@/i18n/useAppI18n";

interface CharacterCreationProps {
  onComplete: (name: string) => void | Promise<void>;
}

export function CharacterCreation({ onComplete }: CharacterCreationProps) {
  const { t } = useAppI18n();
  const [name, setName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async () => {
    if (!name.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await onComplete(name.trim());
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void submit();
  };

  return (
    <motion.div
      className="flex flex-col items-center justify-center gap-6 w-full"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3, duration: 0.5 }}
    >
      <div className="text-center w-full">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.3, type: "spring", stiffness: 200 }}
          className="mb-4"
        >
          <Sparkles
            size={48}
            className="mx-auto text-amber-400"
            style={{
              filter:
                "drop-shadow(0 0 8px rgba(251, 191, 36, 0.8)) drop-shadow(0 0 16px rgba(251, 191, 36, 0.4))",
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
          {t("landing.characterCreation.title")}
        </h2>
        <p className="text-white/60 text-base">
          {t("landing.characterCreation.description")}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="w-full">
        <LiquidGlass
          padding="16px 20px"
          cornerRadius={24}
          displacementScale={40}
          aberrationIntensity={1}
          fullWidth
        >
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("landing.characterCreation.namePlaceholder")}
            maxLength={20}
            className="w-full bg-transparent border-none outline-none text-white text-center text-lg placeholder:text-white/40"
            autoFocus
          />
        </LiquidGlass>
        <p className="mt-2 min-h-6 text-center text-base text-amber-200" role="status">
          {name.length >= 20 && t("common.nameLimit")}
        </p>

        <div className="flex flex-col gap-3 mt-2">
          <button
            type="submit"
            disabled={!name.trim() || isSubmitting}
            className="w-full cursor-pointer transition-opacity duration-300 disabled:opacity-40"
          >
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
                {isSubmitting ? t("landing.characterCreation.starting") : t("landing.characterCreation.beginAdventure")}
              </span>
            </LiquidGlass>
          </button>
        </div>
      </form>
    </motion.div>
  );
}
