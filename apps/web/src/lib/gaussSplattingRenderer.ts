import { PointerControls, SparkRenderer, SplatMesh, dyno } from "@sparkjsdev/spark";
import * as THREE from "three";

import i18n from "@/i18n";
import { isMobileDevice } from "./deviceDetect";
import { homeSceneCamera, type HomeSceneCamera } from "./homeSceneCamera";
import { createPreviewPointModifier } from "./previewPointModifier";
import { createRadialTransitionModifier } from "./radialTransitionModifier";
import { areAnimationsSettled, isQuaternionSettled } from "./sceneActivity";
import { isSplatViewSettled } from "./splatViewSettled";
import { DEBUG_PREVIEW_DELAY_MS, getProgressiveUrls } from "./sceneUrlHelper";

interface RouteConfig {
  cameraZ?: number;
  rotY: number;
}

function normalizeSceneLoadError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
}

const ROUTE_OFFSETS: Record<string, RouteConfig> = {
  "/": { rotY: 0 },
  "/memories": { rotY: 1.3 },
  "/cg": { rotY: 1.5 },
  "/me": { rotY: 2.5 },
  "/settings": { rotY: 4.45 },
};

// PC idle timeout: stop rendering after no mouse movement for this duration
const MOUSE_IDLE_TIMEOUT_MS = 3000;
const LOGIN_CONTINUOUS_ORBIT_SPEED = 0.06;
const CONTINUOUS_ORBIT_DIRECTION: Record<string, number> = {
  "/login": 1,
  "/register": -1,
};

const HOME_CHAT_CAMERA_Z_OFFSET = -0.28;

const PROGRESSIVE_REVEAL = {
  durationMs: 3000,
  fallbackMaxRadius: 400,
  ringStrength: 0.66,
};
const PROGRESSIVE_REVEAL_RING_COLOR: [number, number, number] = [1.0, 0.92, 0.7];

interface ProgressiveSwapTransitionState {
  frameId: number | null;
  generation: number;
  highMesh: any;
  lowMesh: any;
  maxRadius: number;
  radiusUniform: ReturnType<typeof dyno.dynoFloat>;
}

class GaussSplattingRenderer {
  private static instance: GaussSplattingRenderer | null = null;

  private baseQuaternion = new THREE.Quaternion();
  private boundOnDeviceOrientation: (e: DeviceOrientationEvent) => void;
  private boundOnGyroPermissionGranted: () => void;
  // Bound event handlers
  private boundOnMouseMove: (e: MouseEvent) => void;
  private boundOnResize: () => void;
  private boundOnScreenOrientationChange: () => void;
  private boundOnWebglContextLost: (e: Event) => void;

  private camera: null | THREE.PerspectiveCamera = null;
  private container: HTMLDivElement | null = null;
  private contentGroup: null | THREE.Group = null;
  private controls: null | PointerControls = null;

  private currentCameraZ = 0;
  private sceneCamera: HomeSceneCamera | null = null;

  setSceneCamera(camera: HomeSceneCamera | null): void {
    this.sceneCamera = camera;
    this.startRendering();
  }

  private currentGyroQuaternion = new THREE.Quaternion();
  private currentPathname = "/";
  private currentRotY = 0;
  private currentUrl = "";
  private enableCameraMovement = false;
  private parallaxEnabled = true;
  // Gyro state
  private deviceQuaternion = new THREE.Quaternion();
  private hasBaseQuaternion = false;
  /** True while the preview point-cloud is displayed — drives the bobbing animation. */
  private isBobbing = false;
  // 可变帧率控制
  private isRendering = false; // 是否正在渲染（静止时完全停止）
  private isSuspended = false; // 组件卸载时挂起，阻止所有渲染重启
  private isInitialized = false;
  // Performance
  private fpsFrameCount = 0;
  private fpsLastLogTime = 0;
  private lastTime = 0;

  // Mouse state for parallax
  private currentHoverQuaternion = new THREE.Quaternion();
  private lastMouseMoveTime = 0;
  private mouse = { x: 0, y: 0 };
  private q0 = new THREE.Quaternion();
  private q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));

  private renderer: null | THREE.WebGLRenderer = null;
  private scene: null | THREE.Scene = null;
  private screenOrientation = 0;
  private splatMesh: any = null;
  private targetCameraZ = 0;
  private targetGyroQuaternion = new THREE.Quaternion();

  // Camera state
  private targetRotY = 0;
  // Progressive loading
  private currentDownsample = 2;
  private isWaitingForSceneLoad = false;
  private loadGeneration = 0;
  private progressiveSwap: ProgressiveSwapTransitionState | null = null;
  // Constants for gyro
  private zee = new THREE.Vector3(0, 0, 1);

  private getContinuousOrbitDirection(pathname: string): number {
    return CONTINUOUS_ORBIT_DIRECTION[pathname] ?? 0;
  }

  private isContinuousOrbitPathname(pathname: string): boolean {
    return this.getContinuousOrbitDirection(pathname) !== 0;
  }

  private constructor() {
    this.boundOnMouseMove = this.onMouseMove.bind(this);
    this.boundOnResize = this.onResize.bind(this);
    this.boundOnDeviceOrientation = this.onDeviceOrientation.bind(this);
    this.boundOnScreenOrientationChange = this.onScreenOrientationChange.bind(this);
    this.boundOnGyroPermissionGranted = this.onGyroPermissionGranted.bind(this);
    this.boundOnWebglContextLost = this.onWebglContextLost.bind(this);
  }

  private onWebglContextLost(e: Event): void {
    e.preventDefault();
    console.warn(i18n.t("debugLogs.webglContextLost"));
  }

  static getInstance(): GaussSplattingRenderer {
    if (!GaussSplattingRenderer.instance) {
      GaussSplattingRenderer.instance = new GaussSplattingRenderer();
    }

    return GaussSplattingRenderer.instance;
  }

  dispose(): void {
    // 停止渲染循环
    this.isRendering = false;
    this.isSuspended = false;
    this.isBobbing = false;
    this.isInitialized = false;

    window.removeEventListener("resize", this.boundOnResize);
    window.removeEventListener("mousemove", this.boundOnMouseMove);
    window.removeEventListener("deviceorientation", this.boundOnDeviceOrientation);
    window.removeEventListener("orientationchange", this.boundOnScreenOrientationChange);
    window.removeEventListener("gyro-permission-granted", this.boundOnGyroPermissionGranted);

    this.stopProgressiveSwap({ disposeLowMesh: true });

    if (this.splatMesh?.dispose) {
      this.splatMesh.dispose();
    }

    if (this.renderer) {
      this.renderer.domElement.removeEventListener("webglcontextlost", this.boundOnWebglContextLost);
      this.renderer.dispose();
    }

    if (this.controls) {
      (this.controls as any).dispose?.();
    }

    if (this.container) {
      this.container.innerHTML = "";
    }

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.contentGroup = null;
    this.splatMesh = null;
    this.controls = null;
    this.container = null;
    this.hasBaseQuaternion = false;
  }

  initialize(
    container: HTMLDivElement,
    url: string,
    options?: { onError?: (error: Error) => void; onLoad?: () => void; previewPointEffect?: boolean },
  ): void {
    // If already initialized with same URL and container, just attach
    if (this.isInitialized && this.currentUrl === url && this.renderer) {
      this.attachToContainer(container);

      return;
    }

    // Clean up if reinitializing with different URL
    if (this.isInitialized) {
      this.dispose();
    }

    this.container = container;
    this.currentUrl = url;

    // Performance settings for old iOS
    const isOldIOS =
      /iPhone\s*(X|XS|XR|[1-9]|1[0-2]|SE)/i.test(navigator.userAgent) ||
      (/iPhone/i.test(navigator.userAgent) && /OS\s*(1[0-5])_/i.test(navigator.userAgent));
    const isMobile = isMobileDevice();
    const targetPixelRatio = isOldIOS || isMobile ? 1.0 : Math.min(window.devicePixelRatio, 1.5);
    const targetDownsample = isOldIOS || isMobile ? 4 : 2;
    this.currentDownsample = targetDownsample;
    this.loadGeneration++;
    const gen = this.loadGeneration;

    // Create Three.js scene
    this.scene = new THREE.Scene();
    this.enableCameraMovement = !isMobile;
    this.camera = new THREE.PerspectiveCamera(isMobile ? 80 : 70, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.renderer = new THREE.WebGLRenderer({
      alpha: false,
      antialias: false,
      depth: true,
      powerPreference: "high-performance",
      precision: isOldIOS ? "lowp" : "mediump",
      stencil: false,
    });

    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setSize(window.innerWidth, this.getCanvasHeight());
    this.renderer.setPixelRatio(targetPixelRatio);
    this.renderer.domElement.addEventListener("webglcontextlost", this.boundOnWebglContextLost);

    this.controls = new PointerControls({
      canvas: this.renderer.domElement,
      rotateSpeed: 0.0001,
    });

    this.contentGroup = new THREE.Group();
    this.scene.add(this.contentGroup);

    // Keep the render loop alive until swapScene takes over.
    // The 100k preview needs continuous rendering while it serves as a
    // loading screen; swapScene will manage its own flag lifecycle.
    this.isWaitingForSceneLoad = true;
    this.isBobbing = !!options?.previewPointEffect;
    const objectModifier = options?.previewPointEffect ? createPreviewPointModifier() : undefined;
    this.splatMesh = new SplatMesh({
      downsample: targetDownsample,
      objectModifier,
      url,
      worker: true,
      onLoad: () => {
        if (gen === this.loadGeneration) {
          const spark = this.getSparkRenderer();
          if (spark) spark.needsUpdate = true;
          options?.onLoad?.();
        }
      },
    } as any) as any;

    void this.splatMesh.initialized.catch((error: unknown) => {
      if (gen !== this.loadGeneration) {
        return;
      }

      this.isWaitingForSceneLoad = false;
      this.isBobbing = false;
      this.currentUrl = "";
      options?.onError?.(normalizeSceneLoadError(error));
    });

    this.splatMesh.quaternion.set(1, 0, 0, 0);
    this.contentGroup.add(this.splatMesh);

    // Attach to container
    this.attachToContainer(container);

    // Add event listeners
    window.addEventListener("resize", this.boundOnResize);
    if (this.parallaxEnabled) {
      window.addEventListener("mousemove", this.boundOnMouseMove);
    }
    window.addEventListener("orientationchange", this.boundOnScreenOrientationChange);
    // 陀螺仪权限请求改为由外部触发（点击立绘时），通过 gyro-permission-granted 事件通知
    window.addEventListener("gyro-permission-granted", this.boundOnGyroPermissionGranted);

    this.onScreenOrientationChange();

    // 初始化时间并启动渲染
    this.lastTime = performance.now();
    this.isInitialized = true;

    this.startRendering();
  }

  setChatMode(chatMode: boolean): void {
    const nextCameraZ =
      this.currentPathname === "/" && chatMode
        ? HOME_CHAT_CAMERA_Z_OFFSET
        : 0;

    if (Math.abs(this.targetCameraZ - nextCameraZ) <= 0.001) {
      return;
    }

    this.targetCameraZ = nextCameraZ;
    this.startRendering();
  }

  setParallaxEnabled(enabled: boolean): void {
    if (this.parallaxEnabled === enabled) {
      return;
    }

    this.parallaxEnabled = enabled;

    if (!enabled) {
      window.removeEventListener("mousemove", this.boundOnMouseMove);
      window.removeEventListener("deviceorientation", this.boundOnDeviceOrientation, true);
      this.mouse.x = 0;
      this.mouse.y = 0;
      this.lastMouseMoveTime = 0;
      this.currentHoverQuaternion.identity();
      this.currentGyroQuaternion.identity();
      this.targetGyroQuaternion.identity();
      if (this.contentGroup) {
        this.contentGroup.position.y = 0;
      }
      return;
    }

    if (this.isInitialized && !this.isSuspended) {
      window.addEventListener("mousemove", this.boundOnMouseMove);
      if (this.hasBaseQuaternion) {
        window.addEventListener("deviceorientation", this.boundOnDeviceOrientation, true);
      }
    }

    this.lastMouseMoveTime = performance.now();
    if (this.isBobbing) {
      this.startRendering();
    }
  }

  /**
   * Reattach the existing renderer canvas to a (possibly new) container div.
   * Used when React remounts the component without changing the scene.
   */
  ensureContainer(container: HTMLDivElement): void {
    if (this.isInitialized && this.renderer) {
      this.attachToContainer(container);
    }
  }

  setPathname(pathname: string): void {
    this.currentPathname = pathname;
    this.applyRouteConfig();

    if (this.isContinuousOrbitPathname(pathname)) {
      this.startRendering();
    }
  }

  /**
   * Replace the current SplatMesh without tearing down the WebGL context.
   * Used for progressive loading (100k → full quality swap).
   *
   * The old mesh stays visible while the new one loads in the background.
   * Once the new mesh is ready, the old one is removed and the new one is
   * added to the scene in a single frame — no black flash.
   *
   * When `previewPointEffect` is true (used for 100k preview loading screens),
   * the new mesh gets a stylised point-cloud shader and the scene bobs.
   * The swap is instant (no radial reveal) since the 100k is a loading screen.
   */
  swapScene(
    url: string,
    options?: { instant?: boolean; onError?: (error: Error) => void; onLoad?: () => void; previewPointEffect?: boolean },
  ): void {
    if (!this.isInitialized || !this.contentGroup) {
      return;
    }

    if (this.currentUrl === url) {
      options?.onLoad?.();
      return;
    }

    this.currentUrl = url;
    this.loadGeneration++;
    const gen = this.loadGeneration;
    this.stopProgressiveSwap({ disposeLowMesh: true });

    // Keep a reference to the old mesh — it stays in the scene until the new
    // one finishes loading so the user always sees *something*.
    const oldMesh = this.splatMesh;

    this.isWaitingForSceneLoad = true;

    const objectModifier = options?.previewPointEffect
      ? createPreviewPointModifier()
      : undefined;

    const newMesh = new SplatMesh({
      downsample: this.currentDownsample,
      objectModifier,
      url,
      worker: true,
      onLoad: () => {
        if (gen !== this.loadGeneration) {
          newMesh.dispose?.();
          return;
        }

        if (!this.contentGroup) {
          newMesh.dispose?.();
          return;
        }

        newMesh.quaternion.set(1, 0, 0, 0);
        this.contentGroup.add(newMesh);
        this.splatMesh = newMesh;
        const spark = this.getSparkRenderer();
        if (spark) spark.needsUpdate = true;

        if (options?.previewPointEffect) {
          // Preview mode: instant swap with bobbing (100k loading screen)
          if (oldMesh && this.contentGroup.children.includes(oldMesh)) {
            this.contentGroup.remove(oldMesh);
          }
          if (oldMesh && oldMesh !== newMesh) {
            oldMesh.dispose?.();
          }
          this.isBobbing = true;
          this.isWaitingForSceneLoad = false;
          options?.onLoad?.();
          this.startRendering();
        } else if (options?.instant) {
          if (oldMesh && this.contentGroup.children.includes(oldMesh)) {
            this.contentGroup.remove(oldMesh);
          }
          if (oldMesh && oldMesh !== newMesh) {
            oldMesh.dispose?.();
          }
          this.isBobbing = false;
          this.isWaitingForSceneLoad = false;
          options?.onLoad?.();
          this.startRendering();
        } else {
          // Normal mode: radial reveal transition
          this.startProgressiveReveal({
            generation: gen,
            highMesh: newMesh,
            lowMesh: oldMesh,
            onLoad: options?.onLoad,
          });
        }
      },
    } as any) as any;

    void newMesh.initialized.catch((error: unknown) => {
      if (gen !== this.loadGeneration) {
        return;
      }

      this.isWaitingForSceneLoad = false;
      this.isBobbing = false;
      this.currentUrl = "";
      options?.onError?.(normalizeSceneLoadError(error));
    });

    // Don't add newMesh to the scene yet — it will be added in onLoad.
    // The old mesh stays visible in the meantime.

    // Keep rendering so the old mesh keeps displaying
    this.startRendering();
  }

  /**
   * Load a scene progressively: 100k preview first (with point-cloud effect),
   * then full-res with radial reveal transition.
   *
   * This is the single entry point for all Gaussian scene loading — ensures
   * the 100k loading effect is always used. Handles both first-time
   * initialization and subsequent scene switches.
   *
   * If the renderer is not yet initialized, pass `container` to auto-initialize.
   */
  loadScene(
    baseUrl: string,
    options: {
      container?: HTMLDivElement;
      mobile?: boolean;
      onError?: (error: Error) => void;
      onPreviewLoaded?: () => void;
      onFullLoaded?: () => void;
    },
  ): void {
    const urls = getProgressiveUrls(baseUrl);
    const targetUrl = options.mobile ? urls.mobile : urls.full;

    const onPreviewReady = () => {
      options.onPreviewLoaded?.();

      if (targetUrl === urls.preview) {
        // Preview IS the target (e.g., non-.spz URL) — done
        options.onFullLoaded?.();
        return;
      }

      const doFullLoad = () => {
        this.swapScene(targetUrl, {
          onError: options.onError,
          onLoad: () => options.onFullLoaded?.(),
        });
      };

      if (DEBUG_PREVIEW_DELAY_MS > 0) {
        setTimeout(doFullLoad, DEBUG_PREVIEW_DELAY_MS);
      } else {
        doFullLoad();
      }
    };

    if (!this.isInitialized) {
      if (!options.container) {
        console.error("[GS Renderer] loadScene: container required for first load");
        return;
      }
      this.initialize(options.container, urls.preview, {
        onError: options.onError,
        previewPointEffect: true,
        onLoad: onPreviewReady,
      });
    } else {
      if (options.container) {
        this.ensureContainer(options.container);
      }
      this.swapScene(urls.preview, {
        onError: options.onError,
        previewPointEffect: true,
        onLoad: onPreviewReady,
      });
    }
  }

  loadDirectScene(
    url: string,
    options: {
      container?: HTMLDivElement;
      onError?: (error: Error) => void;
      onLoad?: () => void;
    },
  ): void {
    if (!this.isInitialized) {
      if (!options.container) {
        console.error("[GS Renderer] loadDirectScene: container required for first load");
        return;
      }
      this.initialize(options.container, url, {
        onError: options.onError,
        onLoad: () => {
          this.isWaitingForSceneLoad = false;
          options.onLoad?.();
          this.startRendering();
        },
      });
      return;
    }

    if (options.container) {
      this.ensureContainer(options.container);
    }

    this.swapScene(url, {
      instant: true,
      onError: options.onError,
      onLoad: options.onLoad,
    });
  }

  private clearWorldModifier(mesh: any): void {
    if (!mesh?.worldModifier) {
      return;
    }

    mesh.worldModifier = undefined;
    mesh.updateGenerator?.();
  }

  private stopProgressiveSwap({ disposeLowMesh }: { disposeLowMesh: boolean }): void {
    const state = this.progressiveSwap;
    if (!state) {
      return;
    }

    if (state.frameId !== null) {
      cancelAnimationFrame(state.frameId);
    }

    this.clearWorldModifier(state.highMesh);
    this.clearWorldModifier(state.lowMesh);

    if (disposeLowMesh && state.lowMesh && state.lowMesh !== state.highMesh) {
      if (this.contentGroup?.children.includes(state.lowMesh)) {
        this.contentGroup.remove(state.lowMesh);
      }
      if (state.lowMesh !== this.splatMesh) {
        state.lowMesh.dispose?.();
      }
    }

    this.progressiveSwap = null;
  }

  /**
   * Derive transition parameters from the actual scene geometry.
   * Marble hardcodes maxRadius=400, but that only works for large-scale scenes.
   * Our scenes may be much smaller, so we compute the farthest splat distance
   * from the origin and scale everything accordingly.
   */
  private computeRevealParams(mesh: any): { edgeSoftness: number; maxRadius: number; ringWidth: number } {
    try {
      const box: THREE.Box3 | undefined = mesh.getBoundingBox?.(true);
      if (box) {
        // Max distance from origin (the transition center) to any bounding-box corner.
        const maxDist = Math.max(box.min.length(), box.max.length());
        if (maxDist > 0 && isFinite(maxDist)) {
          const maxRadius = maxDist * 1.2; // 20% margin so every splat is fully revealed
          return {
            edgeSoftness: maxRadius * 0.04,
            maxRadius,
            ringWidth: maxRadius * 0.025,
          };
        }
      }
    } catch {
      // getBoundingBox can throw if mesh isn't fully initialised — fall through
    }
    return {
      edgeSoftness: 4,
      maxRadius: PROGRESSIVE_REVEAL.fallbackMaxRadius,
      ringWidth: 2,
    };
  }

  private startProgressiveReveal({
    generation,
    highMesh,
    lowMesh,
    onLoad,
  }: {
    generation: number;
    highMesh: any;
    lowMesh: any;
    onLoad?: () => void;
  }): void {
    if (!lowMesh || lowMesh === highMesh) {
      this.clearWorldModifier(highMesh);
      this.isWaitingForSceneLoad = false;
      this.startRendering();
      onLoad?.();
      return;
    }

    // Derive maxRadius / edgeSoftness / ringWidth from the actual scene size.
    const revealParams = this.computeRevealParams(highMesh);

    const radius = dyno.dynoFloat(0, "progressiveRevealRadius");
    const center = dyno.dynoVec3([0, 0, 0], "progressiveRevealCenter");
    const edgeSoftness = dyno.dynoFloat(revealParams.edgeSoftness, "progressiveRevealEdgeSoftness");
    const ringColor = dyno.dynoVec3(PROGRESSIVE_REVEAL_RING_COLOR, "progressiveRevealRingColor");
    const ringStrength = dyno.dynoFloat(PROGRESSIVE_REVEAL.ringStrength, "progressiveRevealRingStrength");
    const ringWidth = dyno.dynoFloat(revealParams.ringWidth, "progressiveRevealRingWidth");

    lowMesh.worldModifier = createRadialTransitionModifier({
      center,
      edgeSoftness,
      isHighRes: false,
      radius,
      ringColor,
      ringStrength,
      ringWidth,
    });
    lowMesh.updateGenerator?.();

    highMesh.worldModifier = createRadialTransitionModifier({
      center,
      edgeSoftness,
      isHighRes: true,
      radius,
      ringColor,
      ringStrength,
      ringWidth,
    });
    highMesh.updateGenerator?.();

    const startedAt = performance.now();
    this.progressiveSwap = {
      frameId: null,
      generation,
      highMesh,
      lowMesh,
      maxRadius: revealParams.maxRadius,
      radiusUniform: radius,
    };

    this.isWaitingForSceneLoad = false;

    // Fire onLoad immediately so UI appears simultaneously with the reveal animation
    onLoad?.();

    const tick = () => {
      const state = this.progressiveSwap;
      if (!state || state.generation !== generation) {
        return;
      }

      const elapsed = performance.now() - startedAt;
      const progress = Math.min(1, elapsed / PROGRESSIVE_REVEAL.durationMs);
      // Cubic ease-in-out (matches marble)
      const eased = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      state.radiusUniform.value = eased * state.maxRadius;

      // Force SparkRenderer to re-generate splats with updated radius.
      // SparkRenderer only regenerates when a generator's version changes.
      // During the transition the contentGroup is frozen (isWaitingForSceneLoad),
      // so no transform changes occur and the version never advances on its own.
      state.lowMesh.needsUpdate = true;
      state.highMesh.needsUpdate = true;

      if (progress < 1) {
        state.frameId = requestAnimationFrame(tick);
        return;
      }

      if (this.contentGroup?.children.includes(lowMesh)) {
        this.contentGroup.remove(lowMesh);
      }
      lowMesh.dispose?.();
      this.clearWorldModifier(highMesh);
      this.progressiveSwap = null;

      // Stop bobbing after full-res reveal and reset to neutral position
      this.isBobbing = false;
      if (this.contentGroup) {
        this.contentGroup.position.y = 0;
      }

      this.startRendering();
    };

    this.startRendering();
    this.progressiveSwap.frameId = requestAnimationFrame(tick);
  }

  private applyRouteConfig(): void {
    const routeConfig = ROUTE_OFFSETS[this.currentPathname] ?? { rotY: 0 };

    if (this.isContinuousOrbitPathname(this.currentPathname)) {
      this.targetRotY = this.currentRotY;
      this.targetCameraZ = routeConfig.cameraZ ?? 0;
      this.startRendering();
      return;
    }

    const desiredRotY = routeConfig.rotY;
    const desiredCameraZ = routeConfig.cameraZ ?? 0;

    // Calculate shortest rotation path
    let diff = (desiredRotY - this.currentRotY) % (Math.PI * 2);

    if (diff > Math.PI) {
      diff -= Math.PI * 2;
    }

    if (diff < -Math.PI) {
      diff += Math.PI * 2;
    }

    const newTargetRotY = this.currentRotY + diff;
    const newTargetCameraZ = desiredCameraZ;

    // 设置目标值
    this.targetRotY = newTargetRotY;
    this.targetCameraZ = newTargetCameraZ;

    // 有动画需要播放时启动渲染
    const hasAnimation =
      Math.abs(newTargetRotY - this.currentRotY) > 0.001 || Math.abs(newTargetCameraZ - this.currentCameraZ) > 0.001;

    if (hasAnimation) {
      this.startRendering();
    }
  }

  private animate(): void {
    const time = performance.now();
    const deltaTime = (time - this.lastTime) / 1000;

    this.lastTime = time;

    // Smooth camera transitions (lower values = slower, smoother motion)
    const rotLerpFactor = Math.min(1, 0.8 * deltaTime);

    this.currentRotY += (this.targetRotY - this.currentRotY) * rotLerpFactor;

    const zLerpFactor = Math.min(1, 0.8 * deltaTime);

    this.currentCameraZ += (this.targetCameraZ - this.currentCameraZ) * zLerpFactor;
    const continuousOrbitDirection = this.getContinuousOrbitDirection(this.currentPathname);
    if (continuousOrbitDirection !== 0) {
      this.targetRotY += LOGIN_CONTINUOUS_ORBIT_SPEED * continuousOrbitDirection * deltaTime;
    }

    // Update controls
    if (this.controls && this.camera) {
      this.controls.update(deltaTime, this.camera);
    }

    if (this.camera) {
      const pose = homeSceneCamera(this.sceneCamera, this.currentRotY, this.currentCameraZ);
      this.camera.position.set(...pose.position);
      this.camera.lookAt(...pose.target);

      if (this.enableCameraMovement && this.parallaxEnabled) {
        // 在 lookAt 基础上叠加陀螺仪/鼠标的微小晃动
        if (this.hasBaseQuaternion) {
          // 以当前朝向为基准，叠加陀螺仪偏移
          const baseLookQ = this.camera.quaternion.clone();
          this.currentGyroQuaternion.slerp(this.targetGyroQuaternion, Math.min(1, 8 * deltaTime));
          // 提取陀螺仪相对偏移，然后叠加到 lookAt 基准上
          this.camera.quaternion.copy(baseLookQ).multiply(this.currentGyroQuaternion);
        } else {
          const maxTiltX = Math.PI / 12;
          const maxTiltY = Math.PI / 10;

          // 鼠标空闲超时后，将视差目标衰减到中心(0,0)，使hover quaternion回归identity
          const mouseIdleMs = time - this.lastMouseMoveTime;
          let effectiveMouseX = this.mouse.x;
          let effectiveMouseY = this.mouse.y;
          if (mouseIdleMs >= MOUSE_IDLE_TIMEOUT_MS) {
            const decayFactor = Math.min(1, 2 * deltaTime); // 平滑衰减
            effectiveMouseX = this.mouse.x * (1 - decayFactor);
            effectiveMouseY = this.mouse.y * (1 - decayFactor);
            // 同步更新存储值，使后续帧继续衰减
            this.mouse.x = effectiveMouseX;
            this.mouse.y = effectiveMouseY;
          }

          const targetEuler = new THREE.Euler(
            effectiveMouseY * maxTiltX * 0.15,
            effectiveMouseX * maxTiltY * 0.15,
            0,
            "YXZ",
          );
          const targetHoverQ = new THREE.Quaternion().setFromEuler(targetEuler);
          // 独立累积鼠标偏移 quaternion，避免被 lookAt 每帧重置
          this.currentHoverQuaternion.slerp(targetHoverQ, Math.min(1, 4 * deltaTime));
          // 在 lookAt 基准上叠加完整的累积偏移
          const baseLookQ = this.camera.quaternion.clone();
          this.camera.quaternion.copy(baseLookQ).multiply(this.currentHoverQuaternion);
        }
      }
      // 在禁用镜头晃动的页面，lookAt 已经设定好了方向，无需额外处理
    }

    if (this.contentGroup) {
      // contentGroup 不再旋转，保持原位；旋转效果由摄像机绕轨道运动实现

      // 场景上下晃动（仅在 100k 预览阶段启用）
      if (this.isBobbing && this.parallaxEnabled) {
        const t = time / 1000;
        const bob = Math.sin(t * 0.8) * 0.025 + Math.sin(t * 1.3) * 0.015;
        this.contentGroup.position.y = bob;
      }
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }

    // 检测动画是否完成，决定是否停止渲染
    this.checkAndStopIfIdle();
  }

  private getSparkRenderer(): SparkRenderer | undefined {
    return this.scene?.children.find((child): child is SparkRenderer => child instanceof SparkRenderer);
  }

  // 检测是否可以停止渲染
  private checkAndStopIfIdle(): void {
    // 场景加载中不停止（保持渲染以显示已加载的内容）
    if (this.isWaitingForSceneLoad) {
      return;
    }

    // 全尺寸场景的径向揭示完成前必须持续渲染，即使视差已关闭
    if (this.progressiveSwap) {
      return;
    }

    if (this.isContinuousOrbitPathname(this.currentPathname)) {
      return;
    }

    // PC端镜头视差：鼠标静止超过3秒且hover四元数已回归，允许停止渲染
    if (this.enableCameraMovement && this.parallaxEnabled) {
      const mouseIdleMs = performance.now() - this.lastMouseMoveTime;
      if (mouseIdleMs < MOUSE_IDLE_TIMEOUT_MS) {
        return; // 鼠标最近有活动，继续渲染
      }
      // 鼠标已静止足够久，检查hover quaternion是否回归到单位四元数
      if (!isQuaternionSettled(this.currentHoverQuaternion)) {
        return; // hover偏移尚未衰减完毕，继续渲染
      }
      // 鼠标静止且hover已归零，继续往下检查其它动画
    }

    // 预览阶段晃动动画运行中，不停止渲染
    if (this.isBobbing && this.parallaxEnabled) {
      return;
    }

    // 使用共享的活动检测函数检查动画是否完成
    const animationsSettled = areAnimationsSettled([
      { current: this.currentRotY, target: this.targetRotY },
      { current: this.currentCameraZ, target: this.targetCameraZ },
    ]);

    // 所有动画都完成了，停止渲染
    // （相机四元数不检查：lookAt 产生的基准四元数不是单位四元数，
    //   PC 端视差已由 currentHoverQuaternion 检查覆盖）
    if (animationsSettled) {
      const spark = this.getSparkRenderer();
      if (spark && this.camera && (spark.needsUpdate || !isSplatViewSettled(
        spark.active, spark.defaultView.display, this.camera.matrixWorld, spark.defaultView,
      ))) return;
      this.stopRendering();
    }
  }

  // 渲染循环
  private renderLoop(): void {
    if (!this.isRendering || !this.isInitialized) {return;}

    this.animate();

    this.fpsFrameCount++;
    const now = performance.now();
    if (now - this.fpsLastLogTime >= 2000) {
      this.fpsFrameCount = 0;
      this.fpsLastLogTime = now;
    }

    requestAnimationFrame(() => this.renderLoop());
  }

  // 启动渲染
  private startRendering(): void {
    if (this.isSuspended) {return;}
    if (!this.isInitialized) {return;}
    if (this.isRendering) {return;}

    this.isRendering = true;
    this.lastTime = performance.now(); // 重置时间，避免 deltaTime 过大
    this.fpsLastLogTime = performance.now();
    this.fpsFrameCount = 0;
    this.renderLoop();
  }

  /** Suspend the renderer — stops rendering and removes global event listeners.
   *  Called when GaussSplattingBackground unmounts. Idempotent. */
  suspend(): void {
    if (this.isSuspended) {return;}
    this.isSuspended = true;
    this.stopRendering();

    window.removeEventListener("mousemove", this.boundOnMouseMove);
    window.removeEventListener("resize", this.boundOnResize);
    window.removeEventListener("orientationchange", this.boundOnScreenOrientationChange);
    window.removeEventListener("gyro-permission-granted", this.boundOnGyroPermissionGranted);
    window.removeEventListener("deviceorientation", this.boundOnDeviceOrientation, true);

  }

  /** Resume the renderer — re-adds event listeners and kicks the render loop.
   *  Called when GaussSplattingBackground mounts. Idempotent. */
  resume(): void {
    if (!this.isSuspended) {return;}
    this.isSuspended = false;

    if (!this.isInitialized) {
      return;
    }

    window.addEventListener("resize", this.boundOnResize);
    if (this.parallaxEnabled) {
      window.addEventListener("mousemove", this.boundOnMouseMove);
    }
    window.addEventListener("orientationchange", this.boundOnScreenOrientationChange);
    window.addEventListener("gyro-permission-granted", this.boundOnGyroPermissionGranted);
    if (this.parallaxEnabled && this.hasBaseQuaternion) {
      window.addEventListener("deviceorientation", this.boundOnDeviceOrientation, true);
    }

    this.onResize();
    this.lastTime = performance.now();
    this.startRendering();

  }

  private stopRendering(): void {
    if (!this.isRendering) {return;}

    this.isRendering = false;
  }

  private attachToContainer(container: HTMLDivElement): void {
    if (!this.renderer) {return;}

    // Remove from previous container if needed
    if (this.renderer.domElement.parentElement && this.renderer.domElement.parentElement !== container) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }

    // Clear container and attach
    container.innerHTML = "";
    container.appendChild(this.renderer.domElement);
    this.container = container;

    // Ensure proper size
    this.onResize();
  }

  private getCanvasHeight(): number {
    const styles = getComputedStyle(document.documentElement);
    const lvhFromVar = parseFloat(styles.getPropertyValue("--ios-lvh"));
    const blurFromVar = parseFloat(styles.getPropertyValue("--ios-blur-offset"));

    if (lvhFromVar && blurFromVar) {
      return lvhFromVar + blurFromVar;
    }

    return window.innerHeight;
  }

  private onDeviceOrientation(e: DeviceOrientationEvent): void {
    if (e.alpha === null || e.beta === null || e.gamma === null) {return;}

    const alpha = THREE.MathUtils.degToRad(e.alpha);
    const beta = THREE.MathUtils.degToRad(e.beta);
    const gamma = THREE.MathUtils.degToRad(e.gamma);
    const orient = THREE.MathUtils.degToRad(this.screenOrientation);

    this.setObjectQuaternion(this.deviceQuaternion, alpha, beta, gamma, orient);

    if (!this.hasBaseQuaternion) {
      this.baseQuaternion.copy(this.deviceQuaternion);
      this.hasBaseQuaternion = true;

      return;
    }

    const relativeQ = this.baseQuaternion.clone().invert().multiply(this.deviceQuaternion);
    const relativeEuler = new THREE.Euler().setFromQuaternion(relativeQ, "YXZ");
    const maxAngle = Math.PI / 4;

    relativeEuler.x = THREE.MathUtils.clamp(relativeEuler.x, -maxAngle, maxAngle);
    relativeEuler.y = THREE.MathUtils.clamp(relativeEuler.y, -maxAngle, maxAngle);
    relativeEuler.z = 0;

    this.targetGyroQuaternion.setFromEuler(relativeEuler);
  }

  private onGyroPermissionGranted(): void {
    if (!this.parallaxEnabled) {
      return;
    }

    window.addEventListener("deviceorientation", this.boundOnDeviceOrientation, true);
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.parallaxEnabled) {
      return;
    }

    this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    this.lastMouseMoveTime = performance.now();

    // 如果渲染已停止（鼠标空闲超时后），立即恢复渲染
    if (!this.isRendering && this.isInitialized) {
      this.startRendering();
    }
  }

  private onResize(): void {
    if (!this.camera || !this.renderer) {return;}

    this.camera.aspect = window.innerWidth / this.getCanvasHeight();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, this.getCanvasHeight());
  }

  private onScreenOrientationChange(): void {

    this.screenOrientation = (window as any).orientation || 0;
  }

  private setObjectQuaternion(
    quaternion: THREE.Quaternion,
    alpha: number,
    beta: number,
    gamma: number,
    orient: number,
  ): void {
    const euler = new THREE.Euler(beta, alpha, -gamma, "YXZ");

    quaternion.setFromEuler(euler);
    quaternion.multiply(this.q1);
    quaternion.multiply(this.q0.setFromAxisAngle(this.zee, -orient));
  }
}

export const gaussSplattingRenderer = GaussSplattingRenderer.getInstance();
