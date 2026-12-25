"use client";

import { useState, useRef, useEffect } from "react";
import { X, Play } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

// Only isolated builds need the Web proxy. The main site has no /gallery/* Worker route.
const DRAGON_VIDEO = import.meta.env.VITE_UE_SCENE_URL?.trim()
  ? "/gallery/dragon-flight.mp4"
  : "https://pub-83f9b19206024371b0203adc3cf3c13b.r2.dev/Wan22_I2V_1776567741_00001.mp4";

type GalleryItem = {
  id: number;
  src: string;
  alt: string;
  aspectRatio: string;
  title: string;
  author: string;
  isVideo?: boolean;
  videoUrl?: string;
};

const galleryItems: GalleryItem[] = [
  {
    id: 1,
    src: "/gallery/1.jpg",
    alt: "AI生成的艺术作品 - 粉色头发的女孩",
    aspectRatio: "aspect-[3/4]",
    title: "Neon Dreams",
    author: "ArtStation Pro",
  },
  {
    id: 2,
    src: "/gallery/2.jpg",
    alt: "AI生成的艺术作品 - 眼睛特写",
    aspectRatio: "aspect-[4/3]",
    title: "Cherry Blossom Eye",
    author: "Visual Frisson",
  },
  {
    id: 3,
    src: "/gallery/3.jpg",
    alt: "AI生成的艺术作品 - 宇航员",
    aspectRatio: "aspect-square",
    title: "Retro Astronaut",
    author: "SpaceArtist",
  },
  {
    id: 4,
    src: "/gallery/4.jpg",
    alt: "AI生成的艺术作品 - 云彩",
    aspectRatio: "aspect-[16/9]",
    title: "Cloud Animals",
    author: "DreamScape",
  },
  {
    id: 5,
    src: "/gallery/5.jpg",
    alt: "AI生成的艺术作品 - 紫色山景",
    aspectRatio: "aspect-[2/3]",
    title: "Synthwave Sunset",
    author: "NeonWave",
  },
  {
    id: 6,
    src: "/gallery/6.jpg",
    alt: "AI生成的艺术作品 - 手持烟的画面",
    aspectRatio: "aspect-[4/5]",
    title: "Smoke & Shadows",
    author: "MoodyArt",
  },
  {
    id: 7,
    src: "/gallery/7.jpg",
    alt: "AI生成的艺术作品 - 花园中的动漫角色",
    aspectRatio: "aspect-[3/4]",
    title: "Garden Spirit",
    author: "KawaiiCreator",
  },
  {
    id: 8,
    src: "/gallery/8.jpg",
    alt: "AI生成的艺术作品 - 台阶上的女孩",
    aspectRatio: "aspect-[5/4]",
    title: "Mediterranean Walk",
    author: "StyleArt",
  },
  {
    id: 9,
    src: "/gallery/9.jpg",
    alt: "AI生成的艺术作品 - 骑自行车的素描",
    aspectRatio: "aspect-[16/10]",
    title: "Motion Sketch",
    author: "InkMaster",
  },
  {
    id: 10,
    src: "/gallery/10.jpg",
    alt: "AI生成的艺术作品 - 发光的花朵",
    aspectRatio: "aspect-square",
    title: "Bioluminescent Bloom",
    author: "FantasyFlora",
  },
  {
    id: 11,
    src: "/gallery/11.jpg",
    alt: "AI生成的艺术作品 - 粉发摇滚歌手",
    aspectRatio: "aspect-[2/3]",
    title: "Rock Concert",
    author: "AnimeRock",
  },
  {
    id: 12,
    src: "/gallery/12.jpg",
    alt: "AI生成的艺术作品 - 建筑和爆炸",
    aspectRatio: "aspect-[3/2]",
    title: "Action Scene",
    author: "CinematicVFX",
  },
  // Dragon video
  {
    id: 100,
    src: DRAGON_VIDEO,
    alt: "AI视频 - 龙飞行",
    aspectRatio: "aspect-[16/9]",
    title: "Dragon Flight",
    author: "AnifyUser",
    isVideo: true,
    videoUrl: DRAGON_VIDEO,
  },
];

const ASPECT_RATIO_CLASSES: Record<string, string> = {
  "aspect-[3/4]": "aspect-[3/4]",
  "aspect-[4/3]": "aspect-[4/3]",
  "aspect-square": "aspect-square",
  "aspect-[16/9]": "aspect-video",
  "aspect-[2/3]": "aspect-[2/3]",
  "aspect-[4/5]": "aspect-[4/5]",
  "aspect-[5/4]": "aspect-[5/4]",
  "aspect-[16/10]": "aspect-[16/10]",
  "aspect-[3/2]": "aspect-[3/2]",
};

// Video preview - continuously plays in loop
function VideoPreview({ videoUrl }: { videoUrl: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.play().catch(() => {});
  }, [videoUrl]);

  return (
    <video
      ref={videoRef}
      src={videoUrl}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

export function Gallery() {
  const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);

  return (
    <>
      {/* Masonry Grid */}
      <section className="flex justify-center px-4 pt-8 pb-[calc(4rem+var(--mobile-safe-bottom))] md:px-8">
        <div className="w-full max-w-4xl columns-1 gap-4 sm:columns-2">
          {galleryItems.map((item) => (
            <div
              key={item.id}
              className="group mb-3 break-inside-avoid cursor-pointer overflow-hidden rounded-lg"
              data-ui-feedback="glass"
              onClick={() => setSelectedItem(item)}
            >
              <motion.div
                whileHover={{ scale: 1.02 }}
                transition={{ duration: 0.3 }}
                className={`relative ${ASPECT_RATIO_CLASSES[item.aspectRatio] || "aspect-square"} overflow-hidden rounded-lg transition-transform duration-300`}
              >
                {item.isVideo && item.videoUrl ? (
                  <>
                    {/* Video preview - auto play loop */}
                    <VideoPreview videoUrl={item.videoUrl} />
                    {/* Video badge */}
                    <div className="absolute bottom-2 right-2 px-2 py-1 rounded bg-black/70 text-white text-base flex items-center gap-1 z-10">
                      <Play size={12} className="fill-white" />
                      <span>VIDEO</span>
                    </div>
                    {/* Hover info bar */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                      <p className="text-white text-base font-medium truncate">{item.title}</p>
                      <p className="text-white/60 text-base truncate">{item.author}</p>
                    </div>
                  </>
                ) : (
                  <img
                    src={item.src}
                    alt={item.alt}
                    className="h-full w-full object-cover"
                  />
                )}
              </motion.div>
            </div>
          ))}
        </div>
      </section>

      {/* Lightbox */}
      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 backdrop-blur-sm"
            onClick={() => setSelectedItem(null)}
          >
            <button
              className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              onClick={() => setSelectedItem(null)}
              aria-label="关闭"
            >
              <X className="h-5 w-5" />
            </button>
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="relative max-h-[90vh] max-w-[90vw]"
              onClick={(e) => e.stopPropagation()}
            >
              {selectedItem.isVideo && selectedItem.videoUrl ? (
                <video
                  src={selectedItem.videoUrl}
                  controls
                  autoPlay
                  className="max-h-[80vh] w-auto max-w-full rounded-lg"
                  playsInline
                />
              ) : (
                <img
                  src={selectedItem.src}
                  alt={selectedItem.alt}
                  className="max-h-[90vh] w-auto max-w-full object-contain"
                />
              )}
              <p className="mt-3 text-center text-white/70 text-base">
                {selectedItem.title} • {selectedItem.author}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
