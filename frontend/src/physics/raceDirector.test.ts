import { expect, test } from 'vitest';
import { RaceDirector, type RaceMoment } from './raceDirector';
import type { RaceEntry, RaceView } from './raceSession';
import { roster } from './roster';

function sample(tick: number, moments: RaceMoment[] = []): RaceView {
  const entries: RaceEntry[] = roster.map((code, index) => {
    const x = 2300 - 40 * index;
    return {
      code, color: '', rank: index + 1, gap: 40 * index, action: 'Libre', stops: 0,
      frame: { tick, x, y: 0, forward: 38 } as RaceEntry['frame'],
      guide: { raceDistance: x } as RaceEntry['guide'],
    };
  });
  return { entries, grid: roster, selected: 'VER', overtakes: 0, laps: 2, finished: false, events: [], moments };
}

test('laisse le départ à l’écran, puis fait passer les vingt pilotes à l’antenne', () => {
  const director = new RaceDirector();
  expect(director.update({ ...sample(0), start: { lights: 1, green: false } })?.kind).toBe('start');
  expect(director.update({ ...sample(250), start: { lights: 0, green: true } })?.code).toBe('VER');
  const seen = new Set(['VER']);
  for (let tick = 330; tick <= 6000; tick += 6) {
    const shot = director.update(sample(tick));
    if (shot) seen.add(shot.code);
  }
  expect(seen.size).toBe(20);
});

test('privilégie un dépassement, prend un incident et laisse ensuite la place au peloton', () => {
  const director = new RaceDirector();
  director.update(sample(0));
  const pass: RaceMoment = { kind: 'overtake', tick: 120, code: 'SAI', rival: 'PER' };
  const bump: RaceMoment = { kind: 'incident', tick: 145, code: 'RUS' };
  expect(director.update(sample(179, [pass, bump]))?.code).toBe('VER');
  expect(director.update(sample(180, [pass, bump]))).toMatchObject({ kind: 'overtake', code: 'SAI', rival: pass.rival });
  const laterBump = { ...bump, tick: 420 };
  expect(director.update(sample(449, [pass, laterBump]))?.kind).toBe('overtake');
  expect(director.update(sample(450, [pass, laterBump]))?.kind).toBe('incident');
  const laterPass = { ...pass, tick: 740 };
  expect(director.update(sample(779, [laterBump, laterPass]))?.kind).toBe('incident');
  expect(director.update(sample(780, [laterBump, laterPass]))?.kind).toBe('rotation');
});

test('repère un duel réel et clôt la réalisation sur le pilote classé premier', () => {
  const director = new RaceDirector();
  director.update(sample(0));
  const race = sample(270);
  const [ahead, behind] = race.entries.slice(9, 11);
  behind.frame.x = ahead.frame.x - 9;
  behind.guide.raceDistance = behind.frame.x;
  behind.frame.forward += 3;
  expect(director.update(race)).toEqual({ kind: 'battle', code: behind.code, rival: ahead.code });
  expect(director.update({ ...sample(300), finished: true })).toEqual({ kind: 'finish', code: 'VER' });
});
