import { engineProfiles, type EngineProfile } from './acoustics';

export function combustionWave(context: BaseAudioContext, profile: EngineProfile, intake: boolean) {
  const cylinders = engineProfiles[profile].cylinders;
  const length = 88;
  const cosine = new Float32Array(length);
  const sine = new Float32Array(length);
  const jitter = profile === 'v8' ? 0.11 : 0.045;
  for (let order = 1; order < length; order++) {
    const firingOrder = order / cylinders;
    const decay = Math.exp(-firingOrder / (intake ? 3.3 : 1.85));
    const resonance = 1 + 1.4 * Math.exp(-((firingOrder - (intake ? 2.7 : 0.98)) ** 2) / 0.52);
    for (let cylinder = 0; cylinder < cylinders; cylinder++) {
      const bank = cylinder % 2 === 0 ? 1 : -1;
      const phase = 2 * Math.PI * firingOrder * (cylinder + bank * jitter + (intake ? 0.18 : 0));
      const weight = (1 + bank * (intake ? 0.22 : 0.12)) * (1 + 0.10 * Math.sin(cylinder * 2.4));
      const harmonic = weight * resonance * decay * Math.min(1, firingOrder * 1.9) / cylinders;
      cosine[order] += harmonic * Math.cos(phase);
      sine[order] += harmonic * Math.sin(phase);
    }
  }
  return context.createPeriodicWave(cosine, sine);
}
