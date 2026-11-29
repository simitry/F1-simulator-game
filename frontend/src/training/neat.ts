export const inputCount = 12;
const outputCount = 2;
const firstOutput = inputCount + 1;
const firstHidden = firstOutput + outputCount;

interface Connection {
  from: number;
  to: number;
  innovation: number;
  weight: number;
  enabled: boolean;
}

export interface Genome {
  links: Connection[];
  hidden: number[];
  fitness: number;
}

export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function compileNetwork(genome: Genome) {
  const incoming = new Map<number, Connection[]>();
  const nodes = [...genome.hidden, firstOutput, firstOutput + 1];
  for (const link of genome.links) {
    if (!link.enabled) continue;
    const links = incoming.get(link.to) ?? [];
    links.push(link);
    incoming.set(link.to, links);
  }
  const ordered: number[] = [];
  const seen = new Set<number>();
  function visit(node: number) {
    if (node < firstOutput || seen.has(node)) return;
    seen.add(node);
    for (const link of incoming.get(node) ?? []) visit(link.from);
    ordered.push(node);
  }
  nodes.forEach(visit);
  const calculations = ordered.map((node) => ({ node, incoming: incoming.get(node) ?? [] }));
  const values = new Float64Array(1 + Math.max(...nodes));
  values[inputCount] = 1;
  return (inputs: ArrayLike<number>) => {
    for (let i = 0; i < inputCount; i++) values[i] = inputs[i];
    for (const { node, incoming } of calculations) {
      let sum = 0;
      for (const { from, weight } of incoming) sum += weight * values[from];
      values[node] = Math.tanh(sum);
    }
    return { pedal: values[firstOutput], steering: values[firstOutput + 1] };
  };
}

function distance(a: Genome, b: Genome) {
  const byId = new Map(b.links.map((link) => [link.innovation, link]));
  let shared = 0;
  let weightDistance = 0;
  for (const link of a.links) {
    const other = byId.get(link.innovation);
    if (other) {
      shared++;
      weightDistance += Math.abs(link.weight - other.weight);
    }
  }
  const different = a.links.length + b.links.length - 2 * shared;
  return different / Math.max(10, a.links.length, b.links.length) + 0.55 * weightDistance / Math.max(1, shared);
}

export class NeatPopulation {
  genomes: Genome[];
  speciesCount = 1;
  private nextNode = firstHidden;
  private readonly innovations = new Map<string, number>();
  private readonly splits = new Map<number, number>();
  private readonly random: () => number;

  constructor(readonly size: number, seed: number) {
    this.random = seededRandom(seed);
    this.genomes = Array.from({ length: size }, () => {
      const genome: Genome = { hidden: [], fitness: 0, links: [] };
      for (let from = 0; from <= inputCount; from++) {
        for (let to = firstOutput; to < firstHidden; to++) {
          genome.links.push(this.connection(from, to, (2 * this.random() - 1) * 1.8));
        }
      }
      return genome;
    });
  }

  private pick<T>(values: readonly T[]) { return values[Math.floor(this.random() * values.length)]; }

  private connection(from: number, to: number, weight: number): Connection {
    const key = from + '-' + to;
    const innovation = this.innovations.get(key) ?? this.innovations.size;
    this.innovations.set(key, innovation);
    return { from, to, weight, innovation, enabled: true };
  }

  private addConnection(genome: Genome) {
    const sources = [...Array.from({ length: inputCount + 1 }, (_, node) => node), ...genome.hidden];
    const targets = [firstOutput, firstOutput + 1, ...genome.hidden];
    const reaches = (start: number, end: number): boolean => {
      if (start === end) return true;
      return genome.links.some((link) => link.from === start && reaches(link.to, end));
    };
    for (let attempt = 0; attempt < 12; attempt++) {
      const from = this.pick(sources), to = this.pick(targets);
      if (genome.links.some((link) => link.from === from && link.to === to) || reaches(to, from)) continue;
      genome.links.push(this.connection(from, to, this.random() * 2 - 1));
      return;
    }
  }

  private mutate(genome: Genome) {
    for (const link of genome.links) {
      if (this.random() < 0.82) {
        link.weight = Math.max(-6, Math.min(6, this.random() < 0.07 ? this.random() * 4 - 2 : link.weight + this.random() * 1.3 - 0.65));
      }
    }
    if (this.random() < 0.16 && genome.hidden.length < 24) {
      const link = this.pick(genome.links.filter((item) => item.enabled));
      if (link) {
        const node = this.splits.get(link.innovation) ?? this.nextNode++;
        this.splits.set(link.innovation, node);
        if (!genome.hidden.includes(node)) {
          link.enabled = false;
          genome.hidden.push(node);
          genome.links.push(this.connection(link.from, node, 1), this.connection(node, link.to, link.weight));
        }
      }
    }
    if (this.random() < 0.22) this.addConnection(genome);
    return genome;
  }

  evolve() {
    const groups: Genome[][] = [];
    for (const genome of [...this.genomes].sort((a, b) => b.fitness - a.fitness)) {
      const group = groups.find(([representative]) => distance(genome, representative) < 0.85);
      if (group) group.push(genome);
      else groups.push([genome]);
    }
    this.speciesCount = groups.length;
    const minimum = Math.min(...this.genomes.map(({ fitness }) => fitness));
    const total = (group: Genome[]) => 1 + group.reduce((sum, { fitness }) => sum + fitness - minimum, 0) / group.length;
    const weights = groups.map(total);
    const pool = groups.slice(0, Math.max(1, Math.floor(this.size / 4))).map(([best]) => ({
      hidden: best.hidden.slice(), links: best.links.map((link) => ({ ...link })), fitness: 0,
    }));
    while (pool.length < this.size) {
      let target = this.random() * weights.reduce((sum, weight) => sum + weight, 0);
      const group = groups[weights.findIndex((weight) => (target -= weight) <= 0)] ?? groups[0];
      const contenders = group.slice(0, Math.max(1, Math.ceil(group.length * 0.6)));
      const [primary, secondary] = [this.pick(contenders), this.pick(contenders)].sort((a, b) => b.fitness - a.fitness);
      const byId = new Map(secondary.links.map((link) => [link.innovation, link]));
      const child: Genome = { hidden: primary.hidden.slice(), fitness: 0, links: primary.links.map((own) => {
        const match = byId.get(own.innovation);
        const gene = { ...(match && this.random() < 0.5 ? match : own) };
        if (match && (!own.enabled || !match.enabled)) gene.enabled = this.random() < 0.25;
        return gene;
      }) };
      pool.push(this.mutate(child));
    }
    this.genomes = pool;
  }
}
