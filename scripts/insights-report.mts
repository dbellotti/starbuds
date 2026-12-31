import { CLASSES, CLASS_IDS, MUTATIONS, SKILL_NODES } from '../packages/shared/src/index.ts';

/** One analytics event as stored. Fields are described in packages/client/src/telemetry.ts. */
export interface Row { event: string; at: number; who: string; p: Record<string, unknown> }

const DAY = 86_400_000;
/** Below this many, a percentage is an anecdote. */
const ENOUGH = 20;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const median = (xs: number[]): number => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1] : NaN);
const show = (n: number, digits = 0): string => (Number.isFinite(n) ? n.toFixed(digits) : '-');

/** "40% (22-61, n 18)": the range is where the true rate probably lies (Wilson, 95%). */
export function rate(hits: number, n: number): string {
  if (n === 0) return '-';
  const z = 1.96;
  const p = hits / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return `${show(p * 100)}% (${show(Math.max(0, mid - half) * 100)}-${show(Math.min(1, mid + half) * 100)}, n ${n})${n < ENOUGH ? ' ?' : ''}`;
}

function group<T>(items: T[], by: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const key = by(item);
    const at = out.get(key);
    if (at) at.push(item);
    else out.set(key, [item]);
  }
  return new Map([...out].sort(([a], [b]) => a.localeCompare(b)));
}

const FEW_SECONDS = 10_000;
const FRIENDS = ['co-op', 'couch and co-op'];

/** Everyone in an online game reports it, each under a run id of their own. This puts them back together: they start at
 * the same moment, or (someone who joined late) end at the same moment in the same place. Two rooms starting within
 * seconds of each other could be taken for one, but never two hosts. */
export function games(starts: Row[], ends: Row[]): Row[][] {
  const end = new Map(ends.map((r) => [str(r.p.run_id), r]));
  const all: Row[][] = [];
  const near = (a: Row | undefined, b: Row | undefined, same: string[]): boolean =>
    !!a && !!b && a.who !== b.who && Math.abs(a.at - b.at) <= FEW_SECONDS && same.every((k) => a.p[k] === b.p[k]);
  for (const s of [...starts].sort((a, b) => a.at - b.at)) {
    const friends = FRIENDS.includes(str(s.p.mode));
    const mine = end.get(str(s.p.run_id));
    const game = friends && all.find((g) => FRIENDS.includes(str(g[0].p.mode)) && !(s.p.host === true && g.some((o) => o.p.host === true))
      && g.some((o) => near(o, s, ['night', 'players']) || near(end.get(str(o.p.run_id)), mine, ['night', 'stage', 'phase', 'killed_by'])));
    if (game) game.push(s);
    else all.push([s]);
  }
  return all;
}

function shares(counts: Record<string, number>, top = 6): string {
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => `${k} ${show((v / total) * 100)}%`).join(', ') || '-';
}

const tally = (xs: string[]): Record<string, number> => xs.reduce<Record<string, number>>((all, x) => ({ ...all, [x]: (all[x] ?? 0) + 1 }), {});

function table(rows: Array<Record<string, string | number>>): string[] {
  if (rows.length === 0) return ['  (nothing yet)'];
  const heads = Object.keys(rows[0]);
  const width = heads.map((h) => Math.max(h.length, ...rows.map((r) => String(r[h]).length)));
  const line = (cells: string[]): string => `  ${cells.map((c, i) => c.padEnd(width[i])).join('  ')}`.trimEnd();
  return [line(heads), ...rows.map((r) => line(heads.map((h) => String(r[h]))))];
}

export const cardName = (id: string): string => {
  const node = SKILL_NODES[id];
  return node ? `${node.name} [${node.classId} ${node.branchId.split('.').at(-1)} ${node.tier}]` : MUTATIONS[id]?.name ?? id;
};

export function report(rows: Row[]): string {
  const of = (event: string): Row[] => rows.filter((r) => r.event === event);
  const starts = of('run_started');
  const played = games(starts, of('run_ended'));
  const gameOf = new Map(played.flatMap((g, i) => g.map((r) => [str(r.p.run_id), i] as const)));
  const game = (r: Row): string => String(gameOf.get(str(r.p.run_id)) ?? r.p.run_id);
  // Builds before 2026-12-31 called it a death for everyone else when the host ended the run.
  const calledOff = new Map(of('run_ended').filter((r) => r.p.result === 'left' && r.p.host === true).map((r) => [game(r), r.at]));
  const ends = of('run_ended').map((r) => (r.p.result === 'died' && Math.abs(r.at - (calledOff.get(game(r)) ?? Infinity)) <= FEW_SECONDS
    ? { ...r, p: { ...r.p, result: 'left', killed_by: null } } : r));
  const quit = new Set(ends.filter((r) => r.p.result === 'left').map((r) => str(r.p.run_id)));
  // A stage somebody walked away from is neither cleared nor lost.
  const stages = of('stage_ended').filter((r) => r.p.cleared === true || !quit.has(str(r.p.run_id)));
  const cards = of('card_chosen');
  const ratings = of('run_rated');
  const out: string[] = [];
  const section = (title: string, lines: string[]): void => void out.push('', `## ${title}`, ...lines);

  /** One row for each game, however many people reported it. */
  const once = (rs: Row[]): Row[] => [...group(rs, game).values()].map((g) => g.find((r) => r.p.result === 'won' || r.p.result === 'died') ?? g[0]);

  /* People */
  const opened = new Set(of('game_opened').map((r) => r.who));
  const players = group(starts, (r) => r.who);
  const again = [...players.values()].filter((rs) => rs.length > 1).length;
  const last = Math.max(0, ...rows.map((r) => r.at));
  let old = 0;
  let back = 0;
  for (const rs of players.values()) {
    const first = Math.min(...rs.map((r) => r.at));
    // Only those who have had a next day to come back on.
    if (last - first < 2 * DAY) continue;
    old += 1;
    if (rs.some((r) => Math.floor(r.at / DAY) === Math.floor(first / DAY) + 1)) back += 1;
  }
  section('People', [
    `  opened the game: ${opened.size}, started a run: ${players.size}, runs: ${starts.length}, games: ${played.length}`,
    `  start a second run: ${rate(again, players.size)}`, `  play again the next day: ${rate(back, old)}`,
    `  on a phone: ${rate([...players.values()].filter((rs) => rs.some((r) => r.p.phone === true)).length, players.size)}`
  ]);

  /* Difficulty. A run the player walked away from is not a loss, so rates count finished runs. */
  const finished = ends.filter((r) => r.p.result === 'won' || r.p.result === 'died');
  const setting = (r: Row): string => `${str(r.p.mode)} night ${num(r.p.night)}`;
  const byRun = group(stages, (r) => str(r.p.run_id));
  section('Difficulty: finished games', table([...group(once(finished), setting)].map(([where, rs]) => ({
    where, won: rate(rs.filter((r) => r.p.result === 'won').length, rs.length), 'reached s2': rate(rs.filter((r) => num(r.p.stage) >= 2).length, rs.length),
    'reached s3': rate(rs.filter((r) => num(r.p.stage) >= 3).length, rs.length), 'groups of players': new Set(rs.map((r) => played[Number(game(r))]?.map((o) => o.who).sort().join() ?? r.who)).size
  }))));
  section('Difficulty: finished runs, each player counted', table([...group(finished, (r) => `${setting(r)} ${str(r.p.hero)}`)].map(([key, rs]) => ({
    who: key, won: rate(rs.filter((r) => r.p.result === 'won').length, rs.length),
    'reached s2': rate(rs.filter((r) => num(r.p.stage) >= 2).length, rs.length),
    'reached s3': rate(rs.filter((r) => num(r.p.stage) >= 3).length, rs.length),
    minutes: show(mean(rs.map((r) => num(r.p.seconds))) / 60, 1), silo: show(mean(rs.map((r) => num(r.p.silo))), 1)
  }))));
  section('First run ever seen, against later ones', table([
    ['first', starts.filter((r) => players.get(r.who)?.every((o) => o.at >= r.at))], ['later', starts.filter((r) => players.get(r.who)?.some((o) => o.at < r.at))]
  ].map(([name, rs]) => {
    const ids = new Set((rs as Row[]).map((r) => str(r.p.run_id)));
    const mine = ends.filter((r) => ids.has(str(r.p.run_id)));
    return {
      run: name as string, ended: mine.length, how: shares(tally(mine.map((r) => str(r.p.result)))), 'median minutes': show(median(mine.map((r) => num(r.p.seconds))) / 60, 1),
      'mean stage': show(mean(mine.map((r) => num(r.p.stage))), 1)
    };
  })));
  section('Where and how games end', table([...group(once(ends), (r) => `stage ${num(r.p.stage)} ${str(r.p.phase)}`)].map(([where, rs]) => ({
    where, games: rs.length, how: shares(tally(rs.map((r) => str(r.p.result)))),
    killers: shares(tally(rs.filter((r) => r.p.result === 'died').map((r) => str(r.p.killed_by) || 'world')), 4)
  }))));
  section('Stage by stage', table([...group(stages, (r) => `${setting(r)} stage ${num(r.p.stage)}`)].map(([where, rs]) => {
    const one = once(rs);
    const boss = one.filter((r) => num(r.p.boss_seconds) > 0);
    const left = boss.filter((r) => r.p.cleared !== true && typeof r.p.boss_left_percent === 'number');
    const time = rs.map((r) => Math.max(1, num(r.p.hunt_seconds) + num(r.p.boss_seconds)));
    const hurt: Record<string, number> = {};
    for (const r of rs) for (const [k, v] of Object.entries((r.p.hurt_by ?? {}) as Record<string, unknown>)) hurt[k] = (hurt[k] ?? 0) + num(v);
    return {
      where, 'games cleared': rate(one.filter((r) => r.p.cleared === true).length, one.length), 'boss beaten': rate(boss.filter((r) => r.p.cleared === true).length, boss.length),
      'boss left % if lost': show(median(left.map((r) => num(r.p.boss_left_percent)))),
      'hunt s': show(median(one.map((r) => num(r.p.hunt_seconds)))), 'boss s': show(median(boss.filter((r) => r.p.cleared === true).map((r) => num(r.p.boss_seconds)))),
      level: show(mean(rs.map((r) => num(r.p.level))), 1), dps: show(mean(rs.map((r, i) => num(r.p.damage) / time[i]))),
      downs: show(mean(rs.map((r) => num(r.p.downs))), 1), 'hurt by': shares(hurt, 5)
    };
  })));

  /* Cards. Winning runs see more cards, so a card is judged on the stage it was taken in, against runs that passed it over there. */
  const cleared = new Map<string, boolean>();
  for (const [run, rs] of byRun) for (const r of rs) cleared.set(`${run} ${num(r.p.stage)}`, r.p.cleared === true);
  const seen = new Map<string, { offered: number; taken: number; took: boolean[]; passed: boolean[]; heroes: Set<string> }>();
  for (const r of cards) {
    const done = cleared.get(`${str(r.p.run_id)} ${num(r.p.stage)}`);
    for (const id of list(r.p.offered)) {
      let c = seen.get(id);
      if (!c) seen.set(id, (c = { offered: 0, taken: 0, took: [], passed: [], heroes: new Set() }));
      c.offered += 1;
      if (r.p.picked === id) c.taken += 1;
      if (done !== undefined) (r.p.picked === id ? c.took : c.passed).push(done);
    }
  }
  const cardTable = (skill: boolean): string[] => table([...seen].filter(([id]) => id in SKILL_NODES === skill)
    .sort((a, b) => b[1].taken / b[1].offered - a[1].taken / a[1].offered).map(([id, c]) => ({
      card: cardName(id), taken: rate(c.taken, c.offered), 'cleared stage with it': rate(c.took.filter(Boolean).length, c.took.length),
      'without it': rate(c.passed.filter(Boolean).length, c.passed.length)
    })));
  section('Skill nodes, most wanted first', cardTable(true));
  section('Mutations, most wanted first', cardTable(false));
  const never = [...Object.keys(SKILL_NODES), ...Object.keys(MUTATIONS)].filter((id) => !seen.has(id));
  section('Never offered', [`  ${never.length > 40 ? `${never.length} cards` : never.map(cardName).join(', ') || 'none'}`]);
  section('Choosing', [
    `  median time to choose: ${show(median(cards.map((r) => num(r.p.thought_seconds))), 1)} s, rerolled: ${rate(cards.filter((r) => r.p.rerolled === true).length, cards.length)}`
  ]);
  section('Branches in finished runs', table(CLASS_IDS.flatMap((hero) => {
    const rs = finished.filter((r) => r.p.hero === hero);
    return CLASSES[hero].branches.map((branch) => {
      const depth = (r: Row): number => branch.nodes.filter((n) => list(r.p.build).includes(n.id)).length;
      const main = rs.filter((r) => CLASSES[hero].branches.every((o) => o === branch || o.nodes.filter((n) => list(r.p.build).includes(n.id)).length < depth(r)));
      return {
        branch: `${hero} ${branch.name}`, 'main branch': rate(main.length, rs.length), 'won with it': rate(main.filter((r) => r.p.result === 'won').length, main.length),
        'mean nodes': show(mean(rs.map(depth)), 1), 'reached the end': rate(rs.filter((r) => depth(r) === branch.nodes.length).length, rs.length)
      };
    });
  })));

  /* Feel */
  section('What players said', table([...group(ratings, setting)].map(([where, rs]) => ({ where, answers: rs.length, verdict: shares(tally(rs.map((r) => str(r.p.verdict)))) }))));
  section('Smoothness', table([...group(ends.filter((r) => num(r.p.seconds) > 20), (r) => `${r.p.phone === true ? 'phone' : 'computer'}, detail ${str(r.p.detail)}`)].map(([where, rs]) => ({
    where, runs: rs.length, 'median fps': show(median(rs.map((r) => num(r.p.fps)))), 'runs over 10% slow frames': rate(rs.filter((r) => num(r.p.slow_frames_percent) > 10).length, rs.length)
  }))));
  out.push('', `Ranges are 95% intervals. "?" marks fewer than ${ENOUGH} cases: treat it as a hint at most.`);
  return out.join('\n').trimStart();
}
