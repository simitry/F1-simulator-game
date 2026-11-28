import type { VehicleSnapshot } from '../physics/wasmTypes';
import type { CircuitCamera } from '../scene/cameraViews';
import {
  audibleVolume, clamp01, listenerMix, soundGroups, SoundEvents, soundTelemetry,
  type AudioSettings, type EngineProfile, type SoundEvent, type SoundGroup,
} from './acoustics';
import { combustionWave } from './engineWaves';

export const MAX_TRANSIENTS = 4;

function target(parameter: AudioParam, value: number, time: number, smoothing = 0.035) {
  parameter.cancelScheduledValues(time);
  parameter.setTargetAtTime(value, time, smoothing);
}

function makeNoise(context: BaseAudioContext) {
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * 1.75), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let bits = 2024;
  for (let i = 0; i < samples.length; i++) {
    bits ^= bits << 13;
    bits ^= bits >>> 17;
    bits ^= bits << 5;
    samples[i] = (bits >>> 0) / 2147483648 - 1;
  }
  return buffer;
}

export class RacingSound {
  readonly context: BaseAudioContext;
  private readonly loudness: GainNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly groups: Record<SoundGroup, GainNode>;
  private readonly engineCut: GainNode;
  private readonly engineFilter: BiquadFilterNode;
  private readonly tones: { source: OscillatorNode; gain: GainNode }[];
  private readonly waves: Record<EngineProfile, [PeriodicWave, PeriodicWave]>;
  private readonly grit: ReturnType<RacingSound['filteredNoise']>;
  private readonly texture: AudioBuffer;
  private readonly noise: AudioBufferSourceNode;
  private readonly road: ReturnType<RacingSound['filteredNoise']>;
  private readonly skid: ReturnType<RacingSound['filteredNoise']>;
  private readonly scrape: ReturnType<RacingSound['filteredNoise']>;
  private readonly wind: ReturnType<RacingSound['filteredNoise']>;
  private readonly transients = new Set<AudioBufferSourceNode>();
  private readonly events = new SoundEvents();
  private active = false;
  private attenuation = 1;
  private profile: EngineProfile = 'v8';
  private previousThrottle = 0;
  private liftAt = -Infinity;

  constructor(context: BaseAudioContext) {
    this.context = context;
    this.loudness = context.createGain();
    this.loudness.gain.value = 0;
    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -15;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 5;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.16;
    this.compressor.connect(this.loudness).connect(context.destination);
    this.groups = {
      engine: context.createGain(), tyres: context.createGain(), contacts: context.createGain(), wind: context.createGain(),
    };
    for (const group of soundGroups) this.groups[group].connect(this.compressor);

    this.engineCut = context.createGain();
    this.engineFilter = context.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.Q.value = 0.55;
    const saturation = context.createWaveShaper();
    saturation.curve = Float32Array.from({ length: 512 }, (_, i) => Math.tanh(1.8 * (2 * i / 511 - 1)) / Math.tanh(1.8));
    saturation.oversample = '2x';
    const body = context.createBiquadFilter();
    body.type = 'lowshelf';
    body.frequency.value = 245;
    body.gain.value = 3;
    this.engineCut.connect(saturation).connect(body).connect(this.engineFilter).connect(this.groups.engine);
    this.waves = {
      v8: [combustionWave(context, 'v8', false), combustionWave(context, 'v8', true)],
      v10: [combustionWave(context, 'v10', false), combustionWave(context, 'v10', true)],
    };
    this.tones = [
      this.tone(this.waves.v8[0]),
      this.tone(this.waves.v8[1]),
      this.tone(context.createPeriodicWave(new Float32Array(6), Float32Array.of(0, 0.7, 0.34, 0.10, 0.05, 0.02))),
    ];

    this.texture = makeNoise(context);
    this.noise = context.createBufferSource();
    this.noise.buffer = this.texture;
    this.noise.loop = true;
    this.grit = this.filteredNoise('bandpass', 620, 0.9, this.engineCut);
    this.road = this.filteredNoise('lowpass', 275, 0.75, 'tyres');
    this.skid = this.filteredNoise('bandpass', 1100, 4.5, 'tyres');
    this.scrape = this.filteredNoise('bandpass', 420, 1.8, 'contacts');
    this.wind = this.filteredNoise('lowpass', 490, 0.7, 'wind');
    this.noise.start();
  }

  private tone(wave: PeriodicWave) {
    const source = this.context.createOscillator();
    source.frequency.value = 205;
    source.setPeriodicWave(wave);
    const gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.engineCut);
    source.start();
    return { source, gain };
  }

  private filteredNoise(type: BiquadFilterType, hz: number, q: number, group: SoundGroup | GainNode) {
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = q;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    this.noise.connect(filter).connect(gain).connect(typeof group === 'string' ? this.groups[group] : group);
    return { filter, gain };
  }

  update(frame: VehicleSnapshot | undefined, live: boolean, camera: CircuitCamera, settings: AudioSettings) {
    if (!frame || !live) {
      this.silence();
      return;
    }
    const now = this.context.currentTime;
    if (!this.active) {
      this.events.read(frame);
      this.active = true;
    }
    const state = soundTelemetry(frame, camera, settings.profile);
    if (settings.profile !== this.profile) {
      this.profile = settings.profile;
      this.tones[0].source.setPeriodicWave(this.waves[this.profile][0]);
      this.tones[1].source.setPeriodicWave(this.waves[this.profile][1]);
    }
    if (this.previousThrottle > 0.55 && frame.throttle < 0.13 && state.rpm > 6900 && frame.tick - this.liftAt > 12) {
      this.burst('engine', 390 + 0.042 * state.rpm, 0.11, 0.72, -0.15, frame.tick);
      this.liftAt = frame.tick;
    }
    this.previousThrottle = frame.throttle;
    this.attenuation = state.attenuation;
    target(this.loudness.gain, settings.master, now);
    for (const group of soundGroups) target(this.groups[group].gain, audibleVolume(settings, group) * state.attenuation, now);
    const bright = clamp01((state.rpm - 3500) / 7700);
    const cycle = state.rpm / 120;
    const level = 0.12 + 0.51 * state.load;
    target(this.tones[0].source.frequency, cycle, now, 0.018);
    target(this.tones[1].source.frequency, cycle * 1.003, now, 0.020);
    target(this.tones[2].source.frequency, 2 * cycle, now, 0.022);
    target(this.tones[0].gain.gain, (1 - 0.32 * bright) * level, now);
    target(this.tones[1].gain.gain, (0.14 + 0.58 * bright) * level, now);
    target(this.tones[2].gain.gain, (1 - bright * 0.55) * (0.025 + state.load * 0.092), now);
    target(this.grit.filter.frequency, 380 + 0.95 * state.firingHz, now);
    target(this.grit.gain.gain, 0.025 + state.load * (0.17 + 0.11 * bright), now);
    target(this.engineFilter.frequency, Math.min(state.cutoff, 870 + state.firingHz * 5.4 + state.load * 1700), now);

    target(this.road.filter.frequency, 185 + 520 * state.roll, now);
    target(this.road.gain.gain, 0.11 * state.roll, now);
    target(this.skid.filter.frequency, 880 + 750 * state.squeal + 290 * state.roll, now);
    target(this.skid.gain.gain, 0.58 * state.squeal, now, 0.025);
    target(this.scrape.gain.gain, 0.45 * state.scrape, now, 0.028);
    target(this.wind.filter.frequency, 220 + 710 * state.roll, now);
    target(this.wind.gain.gain, state.roll ** 1.55 * (camera === 'cockpit' ? 0.15 : 0.28), now);
  }

  observe(frame: VehicleSnapshot): SoundEvent[] {
    if (!this.active) return [];
    const events = this.events.read(frame);
    for (const event of events) {
      if (event.kind === 'impact') {
        const strength = Math.sqrt(clamp01(event.impulse / 18000));
        this.burst('contacts', 145 + 440 * strength, 0.21 + 0.14 * strength, 0.38 + 2.1 * strength, event.pan, event.tick);
      } else {
        this.shift(event.kind === 'downshift', event.tick);
      }
    }
    return events;
  }

  private shift(down: boolean, tick: number) {
    const now = this.context.currentTime;
    target(this.engineCut.gain, down ? 0.72 : 0.29, now, 0.008);
    this.engineCut.gain.setTargetAtTime(1, now + (down ? 0.048 : 0.063), 0.030);
    for (const { source } of this.tones) {
      target(source.detune, down ? 210 : -52, now, 0.014);
      source.detune.setTargetAtTime(0, now + 0.067, 0.045);
    }
    this.burst('engine', down ? 540 : 345, down ? 0.13 : 0.095, down ? 0.76 : 0.60, 0, tick);
    this.burst('engine', down ? 1330 : 1730, 0.047, 0.37, 0.09, tick + 2);
  }

  private burst(group: SoundGroup, hz: number, duration: number, level: number, pan: number, tick: number) {
    if (this.transients.size >= MAX_TRANSIENTS) return;
    const now = this.context.currentTime;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const envelope = this.context.createGain();
    const spatial = this.context.createStereoPanner();
    filter.type = group === 'contacts' ? 'lowpass' : 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = group === 'contacts' ? 1.2 : 1.6;
    spatial.pan.value = pan * this.attenuation;
    source.buffer = this.texture;
    source.connect(filter).connect(envelope).connect(spatial).connect(this.groups[group]);
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.linearRampToValueAtTime(level, now + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration);
    this.transients.add(source);
    source.onended = () => {
      this.transients.delete(source);
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
      spatial.disconnect();
    };
    source.start(now, ((tick * 0.173) % 1.0));
    source.stop(now + duration + 0.003);
  }

  silence() {
    if (!this.active) return;
    this.active = false;
    this.previousThrottle = 0;
    this.liftAt = -Infinity;
    this.events.reset();
    const now = this.context.currentTime;
    target(this.loudness.gain, 0, now, 0.016);
    for (const voice of this.transients) voice.stop(now);
  }

  dispose() {
    this.silence();
    for (const { source } of this.tones) source.stop();
    this.noise.stop();
    this.loudness.disconnect();
  }
}
