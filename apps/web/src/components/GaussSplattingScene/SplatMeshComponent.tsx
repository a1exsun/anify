import { useFrame, useThree } from "@react-three/fiber";
import { SplatMesh } from "@sparkjsdev/spark";
import { useEffect, useRef } from "react";
import * as THREE from "three";

import { createPreviewPointModifier } from "@/lib/previewPointModifier";
import { DEBUG_PREVIEW_DELAY_MS } from "@/lib/sceneUrlHelper";

import { sceneIdle } from "./inputState";

interface SplatMeshProps {
  downsample?: number;
  onError?: (error: Error) => void;
  onFullLoaded?: () => void;
  onPreviewLoaded?: () => void;
  /** Apply stylised point-cloud shader to the preview mesh (grid snap + bob). */
  previewPointEffect?: boolean;
  previewUrl?: string;
  url: string;
}

/**
 * State persisted across React StrictMode cleanup/re-mount cycles.
 * Prevents double-loading by reusing the cached SplatMesh instance.
 */
interface MeshState {
  /** key = `${initialUrl}|${targetUrl}|${downsample}` */
  key: string;
  previewMesh: any;
  bgMesh: any;
  /** True while the component is unmounted (paused by StrictMode or real unmount). */
  unmounted: boolean;
  /** Deferred disposal timer — cancelled if re-mounted quickly (StrictMode). */
  disposeTimer: number | null;
  /** Delayed full-res load timer, cleared when scene switches quickly. */
  bgLoadTimer: number | null;
}

// Delay before actually disposing meshes after unmount.
// Long enough for StrictMode's immediate re-mount, short enough to avoid leaks.
const DISPOSE_DELAY_MS = 500;

function normalizeSplatLoadError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Renders a Gaussian Splatting mesh with optional progressive loading.
 *
 * When `previewUrl` is provided, loads the lightweight preview first (100k),
 * shows it immediately, then loads the full-quality mesh in the background
 * and replaces the preview immediately once full-res is ready.
 *
 * Resilient to React 18 StrictMode (effects fire twice in development).
 */
export function SplatMeshComponent({
  downsample = 2,
  onError,
  onFullLoaded,
  onPreviewLoaded,
  previewPointEffect = false,
  previewUrl,
  url,
}: SplatMeshProps) {
  const groupRef = useRef<THREE.Group>(null!);
  const activeMeshRef = useRef<any>(null);
  const stateRef = useRef<MeshState | null>(null);
  /** True while the preview mesh is displayed (drives continuous rendering for shader animation). */
  const showingPreviewRef = useRef(false);

  // Keep callbacks in a ref so the onLoad closures always use the latest version,
  // even when the mesh was created in a previous StrictMode cycle.
  const callbacksRef = useRef({ onPreviewLoaded, onFullLoaded, onError });
  callbacksRef.current = { onPreviewLoaded, onFullLoaded, onError };

  const { camera } = useThree();

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    const isProgressive = !!previewUrl && previewUrl !== url;
    const initialUrl = isProgressive ? previewUrl! : url;
    const key = `${initialUrl}|${url}|${downsample}`;

    const prev = stateRef.current;

    // ── StrictMode re-mount: reuse cached mesh ──────────────────────
    if (prev && prev.key === key) {
      // Cancel the deferred disposal scheduled by the previous cleanup
      if (prev.disposeTimer !== null) {
        clearTimeout(prev.disposeTimer);
        prev.disposeTimer = null;
      }
      if (prev.bgLoadTimer !== null) {
        clearTimeout(prev.bgLoadTimer);
        prev.bgLoadTimer = null;
      }
      prev.unmounted = false;

      const mesh = prev.bgMesh || prev.previewMesh;
      if (mesh) {
        group.add(mesh);
        activeMeshRef.current = mesh;
      }

      return () => {
        prev.unmounted = true;
        if (mesh) group.remove(mesh);
        prev.disposeTimer = window.setTimeout(() => {
          prev.previewMesh?.dispose?.();
          prev.bgMesh?.dispose?.();
          if (stateRef.current === prev) stateRef.current = null;
          activeMeshRef.current = null;
        }, DISPOSE_DELAY_MS);
      };
    }

    // ── New URL: dispose old state ──────────────────────────────────
    if (prev) {
      if (prev.disposeTimer !== null) clearTimeout(prev.disposeTimer);
      if (prev.bgLoadTimer !== null) clearTimeout(prev.bgLoadTimer);
      prev.previewMesh?.dispose?.();
      prev.bgMesh?.dispose?.();
    }

    const state: MeshState = {
      key,
      previewMesh: null,
      bgMesh: null,
      unmounted: false,
      disposeTimer: null,
      bgLoadTimer: null,
    };
    stateRef.current = state;

    // ── Create preview (or direct) mesh ─────────────────────────────
    const objectModifier = isProgressive && previewPointEffect
      ? createPreviewPointModifier()
      : undefined;

    const mesh = new SplatMesh({
      downsample,
      objectModifier,
      url: initialUrl,
      worker: true,
    } as any) as any;

    mesh.quaternion.set(1, 0, 0, 0);
    state.previewMesh = mesh;
    group.add(mesh);
    activeMeshRef.current = mesh;

    void mesh.initialized.then(() => {
      if (state.unmounted || stateRef.current !== state) return;

      if (!isProgressive) {
        callbacksRef.current.onFullLoaded?.();
        return;
      }

      showingPreviewRef.current = true;
      callbacksRef.current.onPreviewLoaded?.();

      const startBgLoad = () => {
        if (state.unmounted || stateRef.current !== state) return;

        const bgMesh = new SplatMesh({
          downsample,
          url,
          worker: true,
        } as any) as any;
        state.bgMesh = bgMesh;
        state.bgLoadTimer = null;

        void bgMesh.initialized.then(() => {
          if (state.unmounted || stateRef.current !== state) return;
          bgMesh.quaternion.set(1, 0, 0, 0);
          group.add(bgMesh);
          activeMeshRef.current = bgMesh;
          if (group.children.includes(mesh)) {
            group.remove(mesh);
          }
          mesh.dispose?.();
          state.previewMesh = null;
          showingPreviewRef.current = false;
          if (group.position.y !== 0) {
            group.position.y = 0;
          }
          callbacksRef.current.onFullLoaded?.();
        }).catch((error: unknown) => {
          if (state.unmounted || stateRef.current !== state) return;
          callbacksRef.current.onError?.(normalizeSplatLoadError(error));
        });
      };

      if (DEBUG_PREVIEW_DELAY_MS > 0) {
        state.bgLoadTimer = window.setTimeout(startBgLoad, DEBUG_PREVIEW_DELAY_MS);
      } else {
        startBgLoad();
      }
    }).catch((error: unknown) => {
      if (state.unmounted || stateRef.current !== state) return;
      callbacksRef.current.onError?.(normalizeSplatLoadError(error));
    });

    return () => {
      state.unmounted = true;
      showingPreviewRef.current = false;
      if (state.bgLoadTimer !== null) {
        clearTimeout(state.bgLoadTimer);
        state.bgLoadTimer = null;
      }
      group.remove(mesh);
      // Also remove bgMesh (full-quality) from scene graph immediately
      if (state.bgMesh) group.remove(state.bgMesh);
      // Don't dispose immediately — keep for potential StrictMode re-mount.
      // If no re-mount happens within DISPOSE_DELAY_MS, dispose for real.
      state.disposeTimer = window.setTimeout(() => {
        state.previewMesh?.dispose?.();
        state.bgMesh?.dispose?.();
        if (stateRef.current === state) stateRef.current = null;
        activeMeshRef.current = null;
      }, DISPOSE_DELAY_MS);
    };
  }, [url, previewUrl, downsample, previewPointEffect]);

  useFrame((_state, delta) => {
    const t = performance.now() / 1000;
    const group = groupRef.current;

    // 空闲时跳过 update() 以节省 GPU 排序开销（相机未移动时排序结果不变）
    if (!sceneIdle) {
      activeMeshRef.current?.update?.({
        deltaTime: delta,
        globalEdits: [],
        time: t,
        viewToWorld: camera.matrixWorld,
      });
    }

    // Bobbing animation during preview phase (same formula as homepage)
    if (group) {
      if (showingPreviewRef.current && previewPointEffect) {
        const bob = Math.sin(t * 0.8) * 0.025 + Math.sin(t * 1.3) * 0.015;
        group.position.y = bob;
      } else if (group.position.y !== 0) {
        group.position.y = 0;
      }
    }
  });

  return <group ref={groupRef} />;
}
