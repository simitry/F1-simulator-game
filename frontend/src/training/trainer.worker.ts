import { clamp, gridPose, projectPosition, timingOrigin, wrap } from '../physics/referenceDriver';
import { WasmEngine } from '../physics/wasmEngine';
import { compileNetwork, inputCount, NeatPopulation, type Genome } from './neat';
import type { Candidate, LapSample, TrainingCommand, TrainingConfig, TrainingFrame, TrainingReplay, TrainingResult,
  TrainingUpdate, TrialEnd } from './trainingTypes';
import type { CircuitTrack } from '../circuitMap';

const emit = (event: TrainingUpdate) => self.postMessage(event);
let paused = false;
let wake: (() => void) | undefined;

async function yieldControl(onPause?: () => void) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  if (!paused) return;
  onPause?.();
  emit({ type: 'paused' });
  await new Promise<void>((resolve) => { wake = resolve; });
}

async function train(track: CircuitTrack, config: TrainingConfig) {
  const origin = timingOrigin(track);
  const pose = gridPose(track, 0, 0);
  const car = await WasmEngine.create(pose, track);
  const population = new NeatPopulation(config.population, config.seed);
  let champion: TrainingResult | undefined;
  let slice = performance.now();
  let lastPublished = -Infinity;

  async function evaluate(genome: Genome, candidate: Candidate) {
    car.reset(pose, origin);
    const brains = compileNetwork(genome);
    const inputs = new Float64Array(inputCount);
    const trace: LapSample[] = [[pose.x, pose.y, 0, 0]];
    let frame = car.snapshot();
    let station = origin;
    let progress = 0, best = 0, lastAdvance = 0, lapTime: number | undefined;
    let fitness = 0;
    let end: TrialEnd = 'timeLimit';
    const frames: TrainingFrame[] = [{ vehicle: frame, distance: 0 }];
    const observation = (): TrainingFrame => ({ vehicle: frame, distance: clamp(progress, 0, track.length_m) });
    const publish = (finished?: TrialEnd) => {
      emit({ type: 'live', value: { ...candidate, frame: observation(), end: finished } });
      lastPublished = performance.now();
    };
    if (lastPublished === -Infinity) publish();
    const limit = Math.ceil(track.length_m / 19 * 60);
    for (let tick = 0; tick < limit; tick += 3) {
      for (let ray = 0; ray < 8; ray++) inputs[ray] = Math.log1p(frame.rays[ray].distance) / Math.log(121);
      inputs[8] = clamp(frame.forward / 85, -1, 1);
      inputs[9] = clamp(frame.lateral / 10, -1, 1);
      inputs[10] = clamp(frame.yawRate / 1.8, -1, 1);
      inputs[11] = clamp(frame.steering / 0.42, -1, 1);
      const { pedal, steering } = brains(inputs);
      const action = { throttle: Math.max(0, pedal), brake: Math.max(0, -pedal), steering: steering * 0.42 };
      for (let step = 0; step < 3; step++) car.step(action);
      const next = car.snapshot();
      car.updateRoad(next);
      const projected = projectPosition(track, next.x, next.y, station).station;
      const delta = wrap(projected - station + track.length_m / 2, track.length_m) - track.length_m / 2;
      const pathLength = Math.hypot(next.x - frame.x, next.y - frame.y);
      const advance = clamp(delta, -1.35 * pathLength, 1.35 * pathLength);
      const valid = !next.collisionCount && (next.terrain?.outside ?? 0) <= 0.60;
      if (valid) {
        if (progress + advance >= track.length_m) {
          lapTime = frame.time + (next.time - frame.time) * (track.length_m - progress) / advance;
        }
        progress += advance;
        if (progress > best + 0.035) { best = progress; lastAdvance = next.time; }
        fitness += advance;
      }
      if (tick % 15 === 0 || !valid || lapTime !== undefined) trace.push([next.x, next.y, next.forward, next.time]);
      frame = next;
      station = projected;
      if (frame.tick % 6 === 0) frames.push(observation());
      if (!valid || lapTime !== undefined || frame.time - lastAdvance > 3.5 || progress < -9) {
        end = !valid ? next.collisionCount ? 'collision' : 'offTrack'
          : lapTime !== undefined ? 'lap' : progress < -9 ? 'reverse' : 'stalled';
        break;
      }
      if (performance.now() - lastPublished >= 85) publish();
      if (performance.now() - slice > 14) {
        await yieldControl(() => publish());
        slice = performance.now();
      }
    }
    if (frames.at(-1)?.vehicle !== frame) frames.push(observation());
    if (performance.now() - lastPublished >= 85 || (candidate.generation === config.generations && candidate.index === config.population)) {
      publish(end);
    }
    fitness = lapTime === undefined ? Math.max(0, Math.min(best, fitness)) : track.length_m * 2 - lapTime * 5;
    const result: TrainingResult = { distance: Math.min(track.length_m, best), lapTime, fitness, trace, genome };
    const replay: TrainingReplay = { ...candidate, frames, end };
    return { result, replay };
  }

  try {
    for (let generation = 1; generation <= config.generations; generation++) {
      const scores: number[] = [];
      const outcomes: Partial<Record<TrialEnd, number>> = {};
      let generationBest = 0;
      let newReplay: TrainingReplay | undefined;
      for (const [index, genome] of population.genomes.entries()) {
        const candidate = { generation, index: index + 1 };
        const { result, replay } = await evaluate(genome, candidate);
        genome.fitness = result.fitness;
        outcomes[replay.end] = (outcomes[replay.end] ?? 0) + 1;
        scores.push(result.distance);
        generationBest = Math.max(generationBest, result.distance);
        if (!champion || result.fitness > champion.fitness) {
          champion = result;
          newReplay = replay;
        }
        emit({ type: 'candidate', ...candidate });
        if (performance.now() - slice > 14) {
          await yieldControl(() => {
            emit({ type: 'live', value: { ...candidate, frame: replay.frames.at(-1)!, end: replay.end } });
          });
          slice = performance.now();
        }
      }
      if (!champion) throw new Error('Aucun candidat évalué.');
      scores.sort((a, b) => a - b);
      population.evolve();
      const median = (scores[Math.floor((scores.length - 1) / 2)] + scores[Math.floor(scores.length / 2)]) / 2;
      emit({ type: 'generation', value: { index: generation, candidates: config.population, species: population.speciesCount,
        median, best: generationBest, outcomes, champion } });
      if (newReplay) emit({ type: 'replay', value: newReplay });
      await yieldControl();
    }
    emit({ type: 'done' });
  } finally {
    car.dispose();
  }
}

self.addEventListener('message', (event: MessageEvent<TrainingCommand>) => {
  const command = event.data;
  if (command.type === 'pause') paused = true;
  if (command.type === 'resume') {
    paused = false;
    wake?.();
    wake = undefined;
  }
  if (command.type === 'start') void train(command.track, command.config).catch((error: unknown) => {
    emit({ type: 'error', message: error instanceof Error ? error.message : 'L’entraînement a été interrompu.' });
  });
});
