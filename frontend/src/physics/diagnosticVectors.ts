import type { VehicleSnapshot } from './wasmTypes';

export interface DiagnosticLayers {
  vectors: boolean;
  sensors: boolean;
  boundaries: boolean;
  trajectory: boolean;
}

export const initialLayers: DiagnosticLayers = {
  vectors: true, sensors: true, boundaries: true, trajectory: true,
};

type Unit = 'm/s' | 'm/s²' | 'N' | 'N·s';
export interface DiagnosticVector {
  label: string;
  unit: Unit;
  color: string;
  x: number;
  y: number;
  axle: number;
}

// Valeurs qui donnent une flèche de 28 pixels à l’échelle ×1.
export const vectorScale: Record<Unit, number> = { 'm/s': 30, 'm/s²': 12, N: 5000, 'N·s': 10000 };

export function diagnosticVectors(vehicle: VehicleSnapshot): DiagnosticVector[] {
  const frontBrake = Math.min(0, vehicle.frontTyreX);
  const sine = Math.sin(vehicle.steering);
  const cosine = Math.cos(vehicle.steering);
  return [
    { label: 'Vitesse', unit: 'm/s', color: '#82c7ff', x: vehicle.forward, y: vehicle.lateral, axle: 0 },
    { label: 'Accélération', unit: 'm/s²', color: '#f4f8fb', x: vehicle.accelerationX, y: vehicle.accelerationY, axle: 0 },
    { label: 'Traction', unit: 'N', color: '#86f6a6', x: vehicle.driveForce, y: 0, axle: -vehicle.rearAxle },
    { label: 'Freinage', unit: 'N', color: '#ff7575', x: frontBrake * (cosine - 1) - vehicle.brakeForce, y: frontBrake * sine, axle: 0 },
    { label: 'Latéral avant', unit: 'N', color: '#ffac70', x: -sine * vehicle.frontTyreY, y: cosine * vehicle.frontTyreY, axle: vehicle.frontAxle },
    { label: 'Latéral arrière', unit: 'N', color: '#e6884e', x: 0, y: vehicle.rearTyreY, axle: -vehicle.rearAxle },
    { label: 'Traînée', unit: 'N', color: '#cfadff', x: vehicle.drag, y: vehicle.dragY, axle: 0 },
    { label: 'Roulement', unit: 'N', color: '#adbad0', x: vehicle.rolling, y: vehicle.rollingY, axle: 0 },
    ...(vehicle.road ? [{ label: 'Gravité dans la pente', unit: 'N' as const, color: '#93e8d8',
      x: vehicle.road.forceX, y: vehicle.road.forceY, axle: 0 }] : []),
    { label: 'Résultante', unit: 'N', color: '#ffe089', x: vehicle.forceX, y: vehicle.forceY, axle: 0 },
  ];
}
