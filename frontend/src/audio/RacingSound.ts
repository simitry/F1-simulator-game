import type { VehicleSnapshot } from '../physics/wasmTypes';
import type { CircuitCamera } from '../scene/cameraViews';
import {
  audibleVolume, clamp01, listenerMix, soundGroups, SoundEvents, soundTelemetry,
  type AudioSettings, type SoundEvent, type SoundGroup,
} from './acoustics';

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
    this.engineCut.connect(this.engineFilter).connect(this.groups.engine);
    this.tones = [
      this.tone([0, 1, 0.34, 0.16, 0.28, 0.13, 0.08, 0.06]),
      this.tone([0, 0.82, 0.56, 0.48, 0.30, 0.23, 0.16, 0.10, 0.08, 0.06]),
      this.tone([0, 0.68, 0.16, 0.67, 0.11, 0.31]),
    ];

    this.texture = makeNoise(context);
    this.noise = context.createBufferSource();
    this.noise.buffer = this.texture;
    this.noise.loop = true;
    this.road = this.filteredNoise('lowpass', 275, 0.75, 'tyres');
    this.skid = this.filteredNoise('bandpass', 1100, 4.5, 'tyres');
    this.scrape = this.filteredNoise('bandpass', 420, 1.8, 'contacts');
    this.wind = this.filteredNoise('lowpass', 490, 0.7, 'wind');
    this.noise.start();
  }

  private tone(harmonics: number[]) {
    const source = this.context.createOscillator();
    source.frequency.value = 205;
    source.setPeriodicWave(this.context.createPeriodicWave(new Float32Array(harmonics.length), Float32Array.from(harmonics)));
    const gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.engineCut);
    source.start();
    return { source, gain };
  }

  private filteredNoise(type: BiquadFilterType, hz: number, q: number, group: SoundGroup) {
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = q;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    this.noise.connect(filter).connect(gain).connect(this.groups[group]);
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
    this.attenuation = state.attenuation;
    target(this.loudness.gain, settings.master, now);
    for (const group of soundGroups) target(this.groups[group].gain, audibleVolume(settings, group) * state.attenuation, now);
    const bright = clamp01((state.rpm - 3500) / 7700);
    const level = 0.15 + 0.29 * state.load;
    target(this.tones[0].source.frequency, state.firingHz, now, 0.022);
    target(this.tones[1].source.frequency, state.firingHz, now, 0.022);
    target(this.tones[2].source.frequency, state.firingHz * (settings.profile === 'v10' ? 0.4 : 0.5), now, 0.022);
    target(this.tones[0].gain.gain, (1 - 0.75 * bright) * level, now);
    target(this.tones[1].gain.gain, bright * level * 0.95, now);
    target(this.tones[2].gain.gain, (1 - bright * 0.5) * (0.038 + state.load * 0.074), now);
    target(this.engineFilter.frequency, Math.min(state.cutoff, 900 + state.firingHz * 5 + state.load * 1350), now);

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
    this.burst('engine', down ? 650 : 1280, down ? 0.14 : 0.085, down ? 0.50 : 0.34, 0, tick);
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
