import { engineProfiles, groupLabels, soundGroups, type EngineProfile, type SoundGroup } from './acoustics';
import type { useRaceAudio } from './useRaceAudio';

export type RaceAudio = ReturnType<typeof useRaceAudio>;

export function AudioControls({ audio }: { audio: RaceAudio }) {
  const { status, settings, setSettings } = audio;
  if (status === 'unavailable') return <p className="audio-message" role="alert">Le navigateur n’a pas pu activer le son.</p>;
  if (status !== 'on') return null;
  const levels = [['master', 'Volume général', settings.master],
    ...soundGroups.map((group) => [group, groupLabels[group], settings.groups[group]] as const)] as const;
  return (
    <details className="audio-controls">
      <summary>Réglages audio</summary>
      <div className="audio-selects">
        <label className="circuit-choice">
          Profil moteur
          <select value={settings.profile} onChange={(event) => setSettings({ ...settings, profile: event.target.value as EngineProfile })}>
            {Object.entries(engineProfiles).map(([id, profile]) => <option key={id} value={id}>{profile.label}</option>)}
          </select>
        </label>
        <label className="circuit-choice">
          Écouter
          <select value={settings.solo} onChange={(event) => setSettings({ ...settings, solo: event.target.value as SoundGroup | 'all' })}>
            <option value="all">Toutes les sources</option>
            {soundGroups.map((group) => <option key={group} value={group}>{groupLabels[group]}</option>)}
          </select>
        </label>
      </div>
      {levels.map(([id, label, value]) => (
        <label className="audio-level" key={id}>
          <span>{label}</span>
          <input aria-label={label} type="range" min={0} max={1} step={0.05} value={value} onChange={(event) => {
            const next = event.target.valueAsNumber;
            setSettings(id === 'master' ? { ...settings, master: next } : { ...settings, groups: { ...settings.groups, [id]: next } });
          }} />
          <span>{Math.round(value * 100)} %</span>
        </label>
      ))}
    </details>
  );
}
