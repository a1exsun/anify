import { useCallback, useEffect, useRef, useState } from "react";
import { useAppI18n } from "@/i18n/useAppI18n";
import { loadImageFromUrl, cropToBlob, type CropArea } from "@/lib/player-avatar";

interface AvatarCropModalProps {
  imageUrl: string;
  onConfirm: (blob: Blob) => void;
  onCancel: () => void;
}

const CANVAS_SIZE = 280;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.15;

export function AvatarCropModal({ imageUrl, onConfirm, onCancel }: AvatarCropModalProps) {
  const { t } = useAppI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadImageFromUrl(imageUrl).then((img) => {
      if (cancelled) return;
      imgRef.current = img;
      const scale = CANVAS_SIZE / Math.min(img.width, img.height);
      setZoom(scale);
      setOffset({
        x: (CANVAS_SIZE - img.width * scale) / 2,
        y: (CANVAS_SIZE - img.height * scale) / 2,
      });
    });
    return () => { cancelled = true; };
  }, [imageUrl]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    ctx.save();
    ctx.beginPath();
    ctx.arc(CANVAS_SIZE / 2, CANVAS_SIZE / 2, CANVAS_SIZE / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, offset.x, offset.y, img.width * zoom, img.height * zoom);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(CANVAS_SIZE / 2, CANVAS_SIZE / 2, CANVAS_SIZE / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.drawImage(img, offset.x, offset.y, img.width * zoom, img.height * zoom);

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.beginPath();
    ctx.rect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.arc(CANVAS_SIZE / 2, CANVAS_SIZE / 2, CANVAS_SIZE / 2, 0, Math.PI * 2, true);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(CANVAS_SIZE / 2, CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }, [offset, zoom]);

  useEffect(() => {
    draw();
  }, [draw]);

  const clampOffset = useCallback((ox: number, oy: number, z: number) => {
    const img = imgRef.current;
    if (!img) return { x: ox, y: oy };
    const w = img.width * z;
    const h = img.height * z;
    return {
      x: Math.min(0, Math.max(CANVAS_SIZE - w, ox)),
      y: Math.min(0, Math.max(CANVAS_SIZE - h, oy)),
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    setOffset(clampOffset(dragStart.current.ox + dx, dragStart.current.oy + dy, zoom));
  };

  const handlePointerUp = () => setDragging(false);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const img = imgRef.current;
    if (!img) return;

    const minZoom = CANVAS_SIZE / Math.max(img.width, img.height);
    const delta = e.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP;
    const newZoom = Math.min(MAX_ZOOM, Math.max(Math.max(MIN_ZOOM, minZoom), zoom + delta));

    const cx = CANVAS_SIZE / 2;
    const cy = CANVAS_SIZE / 2;
    const ratio = newZoom / zoom;
    const newOx = cx - (cx - offset.x) * ratio;
    const newOy = cy - (cy - offset.y) * ratio;

    setZoom(newZoom);
    setOffset(clampOffset(newOx, newOy, newZoom));
  };

  const handleZoomSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    const img = imgRef.current;
    if (!img) return;

    const minZoom = CANVAS_SIZE / Math.max(img.width, img.height);
    const newZoom = Math.max(minZoom, parseFloat(e.target.value));

    const cx = CANVAS_SIZE / 2;
    const cy = CANVAS_SIZE / 2;
    const ratio = newZoom / zoom;
    const newOx = cx - (cx - offset.x) * ratio;
    const newOy = cy - (cy - offset.y) * ratio;

    setZoom(newZoom);
    setOffset(clampOffset(newOx, newOy, newZoom));
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img) return;

    setIsExporting(true);
    try {
      const scale = 1 / zoom;
      const crop: CropArea = {
        x: -offset.x * scale,
        y: -offset.y * scale,
        size: CANVAS_SIZE * scale,
      };
      const blob = await cropToBlob(img, crop);
      onConfirm(blob);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="mx-4 flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border border-white/15 bg-[#1a1a2e]/95 p-6 shadow-2xl">
        <h3 className="text-lg font-semibold text-white">{t("settings.account.avatarCropTitle")}</h3>

        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          className="cursor-grab rounded-full active:cursor-grabbing"
          style={{ touchAction: "none", width: CANVAS_SIZE, height: CANVAS_SIZE }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        />

        <div className="flex w-full items-center gap-3 px-2">
          <span className="text-base text-white/50">-</span>
          <input
            type="range"
            min={0.1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={handleZoomSlider}
            className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-white [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
          />
          <span className="text-base text-white/50">+</span>
        </div>

        <div className="flex w-full gap-3">
          <button
            type="button"
            disabled={isExporting}
            onClick={onCancel}
            className="flex-1 rounded-xl border border-white/15 bg-white/5 py-2.5 text-base font-medium text-white/80 transition hover:bg-white/10"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => { void handleConfirm(); }}
            className="flex-1 rounded-xl bg-white/20 py-2.5 text-base font-medium text-white transition hover:bg-white/30"
          >
            {isExporting ? t("settings.account.avatarUploading") : t("common.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
