import type { VehicleSnapshot } from '../physics/wasmTypes';
import type { CircuitCamera } from '../scene/cameraViews';
import { audibleVolume, engineProfiles, groupLabels, soundGroups, soundTelemetry } from './acoustics';
import type { RaceAudio } from './AudioControls';

const format = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export function AudioDiagnostics({ audio, frame, camera, playing }: {
  audio: RaceAudio; frame: VehicleSnapshot; camera: CircuitCamera; playing: boolean;
}) {
  const { settings, activity } = audio;
  const sound = soundTelemetry(frame, camera, settings.profile);
  const source = { engine: true, tyres: sound.roll > 0 || sound.squeal > 0, contacts: sound.scrape > 0, wind: sound.roll > 0 };
  const audible = audio.status === 'on' && playing && settings.master > 0;
  const active = soundGroups.filter((group) => audible && audibleVolume(settings, group) > 0 && source[group]);
  const last = activity.last;
  const event = !last ? 'Aucun' : last.kind === 'impact'
    ? `Impact · ${format.format(last.impulse)} N·s`
    : `${last.kind === 'upshift' ? 'Montée de rapport' : 'Rétrogradage'} ${last.from} → ${last.to}`;

  return (
    <section className="diagnostic-card audio-diagnostics" aria-labelledby="audio-heading">
      <h4 id="audio-heading">Diagnostic audio</h4>
      <dl className="diagnostic-contact">
        <dt>Profil sonore</dt><dd>{engineProfiles[settings.profile].label}</dd>
        <dt>Régime estimé</dt><dd>{Math.round(sound.rpm).toLocaleString('fr-FR')} tr/min</dd>
        <dt>Fréquence de combustion</dt><dd>{format.format(sound.firingHz)} Hz</dd>
        <dt>Distance d’écoute</dt><dd>{format.format(sound.distance)} m</dd>
        <dt>Volume général</dt><dd>{Math.round(settings.master * 100)} %</dd>
        <dt>Sources continues actives</dt><dd>{active.map((group) => groupLabels[group]).join(', ') || 'Aucune'}</dd>
        <dt>Position véhicule E / N</dt><dd>{format.format(frame.x)} / {format.format(frame.y)} m</dd>
        <dt>Rapports détectés</dt><dd>{activity.shifts}</dd>
        <dt>Impacts détectés</dt><dd>{activity.impacts}</dd>
        <dt>Dernier événement</dt><dd>{event}</dd>
        {last?.kind === 'impact' && <><dt>Contact E / N</dt><dd>{format.format(last.x)} / {format.format(last.y)} m</dd></>}
      </dl>
    </section>
  );
}
