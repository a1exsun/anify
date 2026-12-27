import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { canShowOpening, clearOpening } from '@/adventure-entry/painting';
import { useCurrentWorld } from "@/contexts/WorldContext";
import { useSave } from "@/hooks/useSave";
import type { OpeningPicture } from "@/lib/worldApiResponse";

const MIN_VIEWPORT_COVERAGE_RATIO = 0.75;

export const Route = createFileRoute("/intro")({
  component: OpeningGuard,
  onLeave: clearOpening,
});

type Size = {
  width: number;
  height: number;
};

function getViewportSize(): Size {
  if (typeof window === "undefined") {
    return { width: 1024, height: 768 };
  }

  return {
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

function getIntroImageSize(viewportSize: Size, imageSize?: Size): Size | undefined {
  if (!imageSize || imageSize.width <= 0 || imageSize.height <= 0) {
    return undefined;
  }

  const containScale = Math.min(
    viewportSize.width / imageSize.width,
    viewportSize.height / imageSize.height,
  );
  const minWidthScale = (viewportSize.width * MIN_VIEWPORT_COVERAGE_RATIO) / imageSize.width;
  const minHeightScale = (viewportSize.height * MIN_VIEWPORT_COVERAGE_RATIO) / imageSize.height;
  const scale = Math.max(containScale, minWidthScale, minHeightScale);

  return {
    width: imageSize.width * scale,
    height: imageSize.height * scale,
  };
}

function OpeningGuard() {
  const navigate = useNavigate();
  const { save, record } = useSave();
  const world = useCurrentWorld();
  const allowed = canShowOpening(record?.uid, save);
  const pictures = world?.world.prologue?.pictures ?? [];
  const enterAdventure = (replace: boolean) =>
    void navigate({ to: "/adventure", search: { area: save!.adventure!.areaId, world: save!.worldId }, replace });
  const skipped = allowed && world !== null && pictures.length === 0;
  useEffect(() => {
    // Without a save the root route decides. A second redirect from here would cancel its own, over and over.
    if (save && !allowed) void navigate({ to: "/explore", replace: true });
    else if (skipped) enterAdventure(true);
  }, [allowed, navigate, save, skipped]);
  return allowed && pictures.length > 0 ? <IntroPage onEnd={() => enterAdventure(false)} pictures={pictures} /> : null;
}

function IntroPage({ onEnd, pictures }: { onEnd: () => void; pictures: OpeningPicture[] }) {
  const { t } = useAppI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewportSize, setViewportSize] = useState<Size>(getViewportSize);
  const [imageSizes, setImageSizes] = useState<Record<string, Size>>({});
  const { image: activeImageUrl, text } = pictures[activeIndex]!;
  const activeImageSize = imageSizes[activeImageUrl];
  const activeImageDisplaySize = getIntroImageSize(viewportSize, activeImageSize);
  const progressPercent = ((activeIndex + 1) / pictures.length) * 100;

  const handleAdvance = () => {
    if (activeIndex >= pictures.length - 1) return onEnd();
    setActiveIndex((current) => current + 1);
  };

  const handleImageLoad = (imageUrl: string) => (event: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalHeight, naturalWidth } = event.currentTarget;
    if (!naturalWidth || !naturalHeight) {
      return;
    }

    setImageSizes((current) => {
      const existingSize = current[imageUrl];
      if (existingSize?.width === naturalWidth && existingSize.height === naturalHeight) {
        return current;
      }

      return {
        ...current,
        [imageUrl]: {
          width: naturalWidth,
          height: naturalHeight,
        },
      };
    });
  };

  useEffect(() => {
    const handleResize = () => {
      setViewportSize(getViewportSize());
    };

    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    const nextImageUrl = pictures[activeIndex + 1]?.image;
    if (!nextImageUrl) {
      return;
    }

    const image = new Image();
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        return;
      }

      setImageSizes((current) => {
        const existingSize = current[nextImageUrl];
        if (existingSize?.width === image.naturalWidth && existingSize.height === image.naturalHeight) {
          return current;
        }

        return {
          ...current,
          [nextImageUrl]: {
            width: image.naturalWidth,
            height: image.naturalHeight,
          },
        };
      });
    };
    image.crossOrigin = "anonymous";
    image.src = nextImageUrl;
  }, [activeIndex, pictures]);

  return (
    <div
      className="relative flex min-h-[100dvh] w-full cursor-pointer items-center justify-center overflow-hidden bg-[#040507] text-white"
      onClick={handleAdvance}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background: `
            radial-gradient(circle at top, rgba(214, 180, 107, 0.18), transparent 42%),
            radial-gradient(circle at bottom, rgba(82, 104, 173, 0.22), transparent 38%),
            linear-gradient(180deg, rgba(4, 5, 7, 0.94) 0%, rgba(4, 5, 7, 1) 100%)
          `,
        }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-5 pt-5 sm:px-8 sm:pt-8">
        <div className="mx-auto max-w-5xl">
          <div className="h-[2px] overflow-hidden rounded-full bg-white/10">
            <motion.div
              animate={{ width: `${progressPercent}%` }}
              className="h-full rounded-full bg-gradient-to-r from-[#f4d08a] via-[#f7f3df] to-[#8aa6ff]"
              transition={{ duration: 0.45, ease: "easeOut" }}
            />
          </div>
        </div>
      </div>

      <div className="absolute inset-0 z-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeIndex}
            animate={{ opacity: 1, scale: 1 }}
            className="relative h-full w-full"
            exit={{ opacity: 0, scale: 0.985 }}
            initial={{ opacity: 0, scale: 1.015 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          >
            <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
              <img crossOrigin="anonymous"
                className="absolute inset-x-0 top-0 w-full scale-105 object-cover object-top blur-sm"
                src={activeImageUrl}
                style={{ height: "125%" }}
              />
            </div>
            <div className="absolute inset-0 bg-white/20" />
            {activeImageDisplaySize ? (
              <div className="absolute inset-0 overflow-hidden">
                <img crossOrigin="anonymous"
                  alt={t("intro.imageAlt", { index: activeIndex + 1 })}
                  className="absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2"
                  onLoad={handleImageLoad(activeImageUrl)}
                  src={activeImageUrl}
                  style={{
                    width: `${activeImageDisplaySize.width}px`,
                    height: `${activeImageDisplaySize.height}px`,
                  }}
                />
              </div>
            ) : (
              <img crossOrigin="anonymous"
                alt=""
                className="relative h-full w-full object-contain object-center"
                // A picture that does not load is passed over.
                onError={handleAdvance}
                onLoad={handleImageLoad(activeImageUrl)}
                src={activeImageUrl}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-20 z-20 px-5 sm:bottom-24 sm:px-8">
        <div className={`mx-auto flex max-w-4xl justify-center ${activeImageSize ? "" : "invisible"}`}>
          <LiquidGlass cornerRadius={16}>
            <p
              className="text-center text-base font-bold leading-relaxed text-white md:text-lg"
              style={{
                fontFamily: "var(--font-heading), Georgia, serif",
                textShadow: "0 2px 8px rgba(0,0,0,0.6)",
              }}
            >
              {text}
            </p>
          </LiquidGlass>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-5 pb-6 sm:px-8 sm:pb-8">
        <div className="mx-auto flex max-w-5xl items-center justify-end gap-6 whitespace-nowrap text-base uppercase tracking-[0.32em] text-white/55 max-[389px]:tracking-normal">
          <span>{activeIndex + 1} / {pictures.length}</span>
          <span>{activeIndex >= pictures.length - 1 ? t("intro.tapToEnter") : t("intro.tapToContinue")}</span>
        </div>
      </div>
    </div>
  );
}
