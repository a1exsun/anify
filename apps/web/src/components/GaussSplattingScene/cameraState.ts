export interface CameraOrientation {
  pitch: number;
  yaw: number;
}

const cameraOrientationState: CameraOrientation = {
  pitch: 0,
  yaw: 0,
};

export function getCameraOrientation(): CameraOrientation {
  return { ...cameraOrientationState };
}

export function updateCameraOrientation(yaw: number, pitch: number) {
  cameraOrientationState.yaw = yaw;
  cameraOrientationState.pitch = pitch;
}
