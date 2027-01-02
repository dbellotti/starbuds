import { CLASSES, ENEMIES, STAGES } from '@starbuds/shared';
import type { PlayerSummary, RunSummary } from '@starbuds/shared';

import type { Ctx } from './ctx';
import { gem, h } from './dom';
import { stacksOf, upgradeName, upgradeText } from './stats';
import { KILLED_BY, KILLED_BY_NOTHING, VICTORY_LINE } from './words';

export interface SummaryScreen {
  el: HTMLElement;
  show(summary: RunSummary): void;
}

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function createSummary(ctx: Ctx, playAgain: () => void): SummaryScreen {
  const head = h('header', 'summary-head');
  const list = h('div', 'summary-players');
  const total = h('strong', '', '0');
  const dust = h('div', 'summary-dust', gem(), total, h('span', '', 'stardust for the Silo'));
  const again = ctx.button('Play again', playAgain, 'primary big', 'start');
  again.dataset.first = '';
  const lobby = ctx.button('Back to the lobby', () => ctx.actions.send({ type: 'back-to-lobby' }), 'big', 'back');
  const leave = ctx.button('Leave', () => ctx.actions.leave(), 'quiet', 'back');
  const thanks = h('span', '', 'Noted. The crows thank you.');
  const verdicts = (['too easy', 'just right', 'too hard'] as const).map((verdict) => ctx.button(
    `${verdict[0].toUpperCase()}${verdict.slice(1)}`, () => {
      ctx.actions.rate(verdict);
      again.focus();
      for (const b of verdicts) b.hidden = true;
      question.hidden = true;
      thanks.hidden = false;
    }, 'quiet'
  ));
  const question = h('span', '', 'How was that?');
  const rating = h('div', 'summary-rate', question, ...verdicts, thanks);
  const el = h('section', 'screen summary', head, list, rating, h('footer', 'summary-foot', dust, h('div', 'pair', lobby, again, leave)));
  let counting = 0;

  function countTo(target: number): void {
    cancelAnimationFrame(counting);
    const started = performance.now() + 500;
    const step = (now: number): void => {
      const t = Math.max(0, Math.min(1, (now - started) / 1400));
      total.textContent = String(Math.round(target * (1 - (1 - t) ** 3)));
      dust.classList.toggle('is-done', t >= 1);
      if (t < 1) counting = requestAnimationFrame(step);
    };
    if (ctx.settings.reducedFlashing) step(Infinity);
    else step(performance.now());
  }

  function player(p: PlayerSummary, coop: boolean): HTMLElement {
    const def = CLASSES[p.classId];
    const rows: Array<[string, string]> = [
      ['Level', String(p.level)], ['Kills', p.kills.toLocaleString('en')], ['Damage dealt', Math.round(p.damage).toLocaleString('en')],
      ['Damage taken', Math.round(p.damageTaken).toLocaleString('en')]
    ];
    if (coop) rows.push(['Friends rescued', String(p.revives)]);
    // One big number would be the host's; at one computer everybody wants to see their own.
    if (ctx.guests.length > 0) rows.push(['Stardust', `+${p.stardust}`]);
    const box = h(
      'article', `summary-player panel${p.id === ctx.localId ? ' is-me' : ''}`,
      h('div', 'summary-who', ctx.portrait(p.classId, 6.5), h('div', '', h('strong', 'who', p.name), h('span', 'class-role', gem(), def.title))),
      h('dl', 'stat-list', ...rows.flatMap(([name, value]) => [h('dt', '', name), h('dd', '', value)])),
      h('div', 'summary-build', ...[...stacksOf(p.build)].map(([id, n]) => {
        const chip = h('span', 'chip', ctx.icon(id, 1.9), n > 1 && h('b', '', `×${n}`));
        chip.title = `${upgradeName(id)}: ${upgradeText(id)}`;
        return chip;
      }))
    );
    box.dataset.gem = p.classId;
    return box;
  }

  return {
    el,
    show(summary) {
      rating.hidden = !ctx.settings.shareStats;
      question.hidden = false;
      thanks.hidden = true;
      for (const b of verdicts) b.hidden = false;
      const stage = STAGES[Math.min(summary.stage, STAGES.length - 1)];
      const killer = summary.killedBy;
      el.classList.toggle('is-victory', summary.victory);
      head.replaceChildren(
        h('h1', '', summary.victory ? 'Lights out' : 'You are compost'),
        h('p', 'summary-line', summary.victory ? VICTORY_LINE : killer ? KILLED_BY[killer] : KILLED_BY_NOTHING),
        h('p', 'summary-facts', `Night ${summary.night}. ${clock(summary.seconds)} on the clock. `,
          summary.victory ? 'All three stages cleared.' : `Fell at ${stage.name}${killer ? ` to ${ENEMIES[killer].name}` : ''}.`),
        h('ol', 'route', ...STAGES.map((s, i) => {
          const state = summary.victory || i < summary.stage ? 'is-cleared' : i === summary.stage ? 'is-here' : 'is-ahead';
          const said = { 'is-cleared': 'Cleared', 'is-here': 'You got here', 'is-ahead': 'Not reached' }[state];
          return h('li', state, h('strong', '', s.name), h('span', '', said));
        }))
      );
      list.replaceChildren(...summary.players.map((p) => player(p, summary.players.length > 1)));
      dust.hidden = ctx.guests.length > 0;
      list.dataset.count = String(summary.players.length);
      countTo(summary.players.find((p) => p.id === ctx.localId)?.stardust ?? 0);
    }
  };
}
