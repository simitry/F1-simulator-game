export type SceneCamera = 'cockpit' | 'chase' | 'aerial' | 'tv';
export type CircuitCamera = 'map' | 'follow' | SceneCamera;
export type GraphicsQuality = 'low' | 'medium' | 'high';

type Rig = { position: [number, number, number]; target: [number, number, number]; fov: number; near: number };
export const cameraRigs: Record<SceneCamera, Rig> = {
  cockpit: { position: [-0.49, 1.31, 0], target: [34, -0.35, 0], fov: 62, near: 0.065 },
  chase: { position: [-9.7, 4.05, 0.05], target: [12, 0.7, 0], fov: 55, near: 0.25 },
  aerial: { position: [-37, 72, 24], target: [23, 0, 0], fov: 52, near: 0.8 },
  tv: { position: [-22, 7, 23], target: [0, 0.5, 0], fov: 46, near: 0.4 },
};
