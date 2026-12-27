import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { canShowOpening, clearOpening } from '@/adventure-entry/painting';
import { useSave } from "@/hooks/useSave";
import { getCurrentAccountSession } from "@/lib/account";
import { useSettingsStore } from "@/stores/settingsStore";

const MIN_VIEWPORT_COVERAGE_RATIO = 0.75;

const INTRO_IMAGE_FILENAMES = [
  "1.webp",
  "2.webp",
  "3.webp",
  "4.webp",
  "5.webp",
  "6.webp",
  "7.webp",
  "8.webp",
  "9.webp",
] as const;

const INTRO_IMAGE_URLS = INTRO_IMAGE_FILENAMES.map(
  (filename) => `/r2/web/v1/prologue/${filename}`,
);

const INTRO_IMAGE_COPY_EN = [
  "This was my homeland, the County of Mistfen—once the most prosperous city-state on the western reaches of the continent. The swirling mists that clung to our lands had been a blessing to our people for generations…",
  "Until a plague swept through. A sickness that brought black, bloated affliction, snuffing out lives in mere days. The mists, once our sacred boon, twisted into a fatal accomplice, accelerating the spread of the pestilence. No one had time to mount a defense, and the city-state crumbled into ruin almost overnight.",
  "The blight soon spilled over into the surrounding realms. Some city-states sealed off nearly all their roads, imposing ironclad controls on all movement in and out of their walls.",
  "They clung to the protection of their land spirits within, chanting prayers without cease day and night in their temples, as if bidding a long, reluctant farewell to the world they had known.",
  "The once-thriving trade hubs, where caravans had flowed north and south for decades…",
  "ground to a dead halt.",
  "The taverns still roared with round-the-clock revelry, yet it was no longer the ease of prosperity, but the desperate, final debauchery of a world staring down its end.",
  "And of course, there were countless other horrors and hardships to come...",
  "It is here, at this very moment, that my story truly begins.",
] as const;

const INTRO_IMAGE_COPY_ZH = [
  "这里是我的故乡雾泽郡，那时大陆西侧最繁华的城邦，萦绕的薄雾曾是我们世代的福泽。",
  "直到一场瘟疫席卷而来，黑肿的病症几天内就能夺人性命，而雾气反成了加速疫病传播的催命帮凶，没有人来得及做应对，城邦的衰败仿佛就在一夜之间。",
  "消极的影响也很快外溢到了周边地区：有的城邦几乎封了所有的路，严格控制人员出入，",
  "一心在城内守着地灵的庇护，在神殿里日夜不停的吟念祷文，像在做一场依依不舍的告别；",
  "曾经南来北往的贸易枢纽，商队往来绵延数十年……",
  "就此断了营生。",
  "酒馆里仍持续着的日夜狂欢，不是富足的安逸，而是末日狂欢；",
  "当然，还有不少其他的麻烦……",
  "我的故事，就从此刻正式开始了。",
] as const;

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
  const allowed = canShowOpening(record?.uid, save);
  useEffect(() => {
    // Without a save the root route decides. A second redirect from here would cancel its own, over and over.
    if (save && !allowed) void navigate({ to: "/explore", replace: true });
  }, [allowed, navigate, save]);
  return allowed ? <IntroPage /> : null;
}

function IntroPage() {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const { save } = useSave();
  const displayLanguage = useSettingsStore((state) => state.display.language);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewportSize, setViewportSize] = useState<Size>(getViewportSize);
  const [imageSizes, setImageSizes] = useState<Record<string, Size>>({});
  const introImageCopy = displayLanguage === "zh" ? INTRO_IMAGE_COPY_ZH : INTRO_IMAGE_COPY_EN;
  const activeImageUrl = INTRO_IMAGE_URLS[activeIndex] ?? INTRO_IMAGE_URLS[0];
  const activeImageCopy = introImageCopy[activeIndex] ?? introImageCopy[0];
  const activeImageSize = imageSizes[activeImageUrl];
  const activeImageDisplaySize = getIntroImageSize(viewportSize, activeImageSize);
  const progressPercent = ((activeIndex + 1) / INTRO_IMAGE_URLS.length) * 100;

  const enterAdventure = () => {
    const accountUid = getCurrentAccountSession()?.uid;
    if (!accountUid || !save?.adventure?.campaignZero || save.battleState || save.companion) return;
    navigate({ to: "/adventure", search: { area: save.adventure.areaId, world: save.worldId } });
  };

  const handleAdvance = () => {
    if (activeIndex >= INTRO_IMAGE_URLS.length - 1) return enterAdventure();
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
    const nextImageUrl = INTRO_IMAGE_URLS[activeIndex + 1];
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
  }, [activeIndex]);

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
            key={activeImageUrl}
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
                // These pictures and their words tell the story of the official world. Where they are missing, another world is played.
                onError={enterAdventure}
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
              {activeImageCopy}
            </p>
          </LiquidGlass>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-5 pb-6 sm:px-8 sm:pb-8">
        <div className="mx-auto flex max-w-5xl items-center justify-end gap-6 whitespace-nowrap text-base uppercase tracking-[0.32em] text-white/55 max-[389px]:tracking-normal">
          <span>{activeIndex + 1} / {INTRO_IMAGE_URLS.length}</span>
          <span>{activeIndex >= INTRO_IMAGE_URLS.length - 1 ? t("intro.tapToEnter") : t("intro.tapToContinue")}</span>
        </div>
      </div>
    </div>
  );
}
