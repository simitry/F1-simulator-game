import type { RaceEntry, RaceView } from './raceSession';
import type { RaceCode } from './roster';

export type TvShot = {
  code: RaceCode;
  rival?: RaceCode;
  kind: 'start' | 'rotation' | 'battle' | 'overtake' | 'incident' | 'pit' | 'finish';
};

export type RaceMoment = TvShot & { kind: 'overtake' | 'incident'; tick: number };

const MIN_SHOT_TICKS = 180;
const ROTATION_TICKS = 270;
const HIGHLIGHT_TICKS = 330;
const FRESH_MOMENT_TICKS = 300;

const onTrack = (entry: RaceEntry) => !entry.pit || entry.pit === 'Entrée prévue';
const separation = (a: RaceEntry, b: RaceEntry) => Math.hypot(a.frame.x - b.frame.x, a.frame.y - b.frame.y);

export class RaceDirector {
  private shot?: TvShot;
  private cutAt = 0;
  private readonly lastShown = new Map<RaceCode, number>();
  private lastMomentTick = -Infinity;
  private highlightsSinceRotation = 0;

  update(race: RaceView): TvShot | undefined {
    const leader = race.entries[0];
    if (!leader) return;
    const tick = leader.frame.tick;
    if (race.finished) {
      return this.shot?.kind === 'finish' ? this.shot : this.cut({ kind: 'finish', code: leader.code }, tick);
    }
    if (!this.shot) {
      const subject = race.entries.find((entry) => entry.code === race.selected) ?? leader;
      return this.cut({ kind: race.start ? 'start' : 'rotation', code: subject.code, rival: this.closeNeighbor(race.entries, subject) }, tick);
    }
    if (race.start?.lights || race.start?.green) return this.shot;
    const elapsed = tick - this.cutAt;
    if (elapsed < MIN_SHOT_TICKS) return this.shot;

    const featured = this.shot.kind !== 'start' && this.shot.kind !== 'rotation';
    const dueForRotation = this.highlightsSinceRotation >= 2;
    const moment = dueForRotation ? undefined : this.findMoment(race.moments ?? [], tick);
    if (moment && (!featured || elapsed >= ROTATION_TICKS)) {
      this.lastMomentTick = moment.tick;
      return this.cut({ code: moment.code, rival: moment.rival, kind: moment.kind }, tick);
    }
    if (elapsed < (featured ? HIGHLIGHT_TICKS : ROTATION_TICKS)) return this.shot;

    const running = race.entries.filter((entry) => !entry.retired && !entry.disqualified && entry.finish === undefined);
    if (!running.length) return this.shot;
    if (!dueForRotation) {
      const battle = this.findBattle(running, tick);
      if (battle) return this.cut(battle, tick);
      const pit = running.find((entry) => entry.serviceTime !== undefined && entry.serviceTime < 1.8
        && tick - (this.lastShown.get(entry.code) ?? -Infinity) >= 480);
      if (pit) return this.cut({ kind: 'pit', code: pit.code }, tick);
    }

    let next: RaceEntry | undefined;
    for (const entry of running) {
      if (entry.code === this.shot.code && running.length > 1) continue;
      if (!next || (this.lastShown.get(entry.code) ?? -Infinity) < (this.lastShown.get(next.code) ?? -Infinity)) next = entry;
    }
    return next ? this.cut({ kind: 'rotation', code: next.code, rival: this.closeNeighbor(running, next) }, tick) : this.shot;
  }

  private closeNeighbor(entries: RaceEntry[], subject: RaceEntry) {
    if (!onTrack(subject)) return;
    let rival: RaceCode | undefined;
    let nearest = 32;
    for (const other of entries) {
      if (other === subject || !onTrack(other) || Math.abs((other.guide.raceDistance ?? 0) - (subject.guide.raceDistance ?? 0)) > 32) continue;
      const gap = separation(subject, other);
      if (gap >= nearest) continue;
      nearest = gap;
      rival = other.code;
    }
    return rival;
  }

  private findMoment(moments: readonly RaceMoment[], tick: number) {
    let incident: RaceMoment | undefined;
    for (let index = moments.length - 1; index >= 0; index--) {
      const moment = moments[index];
      if (moment.tick <= this.lastMomentTick || tick - moment.tick > FRESH_MOMENT_TICKS) break;
      if (moment.kind === 'overtake') return moment;
      incident ??= moment;
    }
    return incident;
  }

  private findBattle(running: RaceEntry[], tick: number): TvShot | undefined {
    let shot: TvShot | undefined;
    let best = -Infinity;
    for (let index = 1; index < running.length; index++) {
      const ahead = running[index - 1], behind = running[index];
      if (!onTrack(ahead) || !onTrack(behind) || Math.min(ahead.frame.forward, behind.frame.forward) < 14) continue;
      if (tick - Math.max(this.lastShown.get(ahead.code) ?? -Infinity, this.lastShown.get(behind.code) ?? -Infinity) < 540) continue;
      const gap = (ahead.guide.raceDistance ?? 0) - (behind.guide.raceDistance ?? 0);
      if (gap < 0 || gap > 25 || separation(ahead, behind) > 30) continue;
      const closing = behind.frame.forward - ahead.frame.forward;
      const attacking = behind.action === 'Dépasse';
      if (!attacking && closing < 1.4 && gap > 7) continue;
      const score = 25 - gap + Math.min(9, closing) + (attacking ? 7 : 0);
      if (score <= best) continue;
      best = score;
      shot = { kind: 'battle', code: behind.code, rival: ahead.code };
    }
    return shot;
  }

  private cut(shot: TvShot, tick: number) {
    this.cutAt = tick;
    this.lastShown.set(shot.code, tick);
    const coverage = shot.kind === 'rotation' || shot.kind === 'start';
    if (!coverage && shot.rival) this.lastShown.set(shot.rival, tick);
    this.highlightsSinceRotation = coverage ? 0 : this.highlightsSinceRotation + 1;
    this.shot = shot;
    return shot;
  }
}
