import { BLEEDOUT_SECONDS, CLASSES } from '@starbuds/shared';
import type { ClassId, PlayerSnap } from '@starbuds/shared';

import type { GuestDevice } from '../contracts';
import { key } from './controls';
import type { Ctx } from './ctx';
import { bind, bindClass, bindFill, bindShow, bindText, gem, h } from './dom';

export const LOW_HEALTH = 0.3;

export interface Vitals {
  el: HTMLElement;
  /** Touch screens move these three under the thumb. */
  secondary: HTMLElement;
  dash: HTMLElement;
  ult: HTMLElement;
  setHero(classId: ClassId): void;
  /** `ripe`: an enemy in reach is worth a Phase Dive right now. `name` is shown when two people share the screen, and with it how they are doing once they stop standing. */
  update(p: PlayerSnap, name: string, ripe: boolean): void;
}

/** Health, dashes, ability and ultimate of one player at this computer. `device` fixes the key caps to a guest's controls. */
export function createVitals(ctx: Ctx, device?: GuestDevice): Vitals {
  const secondaryIcon = h('span', 'slot-art');
  const secondaryCover = h('i', 'slot-cover');
  const secondaryText = h('b', 'slot-count', '');
  const secondary = h('div', 'slot slot-skill', secondaryIcon, secondaryCover, secondaryText, key('secondary', true, device));
  const hpFill = h('i', 'fill');
  const hpTrail = h('i', 'trail');
  const shieldFill = h('i', 'shield');
  const hpText = h('span', 'hp-text', '');
  const level = h('span', 'level', '');
  const dashes = h('span', 'dashes');
  const health = h('div', 'health', h('div', 'health-row', level, dashes), h('div', 'trough', hpTrail, hpFill, shieldFill, hpText));
  // Two sharing a screen cannot share the bar along its bottom edge, so each has one under their health.
  const xpFill = h('i', 'fill');
  const xpBar = h('div', 'trough own-xp', xpFill);
  health.append(xpBar);
  const ultFill = h('span', 'ult-fill', gem());
  const ultIcon = h('span', 'ult-art');
  const ult = h('div', 'ult', gem('ult-empty'), ultFill, ultIcon, key('ultimate', true, device));
  const el = h('div', 'vitals', secondary, health, ult);
  const dashIcon = h('span', 'slot-art');
  const dashCover = h('i', 'slot-cover');
  const dash = h('div', 'slot slot-dash', dashIcon, dashCover, key('dash', true, device));

  const setSecondaryCover = bindFill(secondaryCover, 'Y', 60);
  const setSecondaryText = bindText(secondaryText);
  const setSecondaryReady = bindClass(secondary, 'is-ready');
  const setSecondaryRipe = bindClass(secondary, 'is-ripe');
  const setHp = bindFill(hpFill);
  const setHpTrail = bindFill(hpTrail);
  const setShield = bindFill(shieldFill);
  const setXp = bindFill(xpFill);
  const showXp = bindShow(xpBar);
  const setHpNumbers = bindText(hpText);
  const setLevel = bindText(level);
  const setLow = bindClass(health, 'is-low');
  const setMode = bind((mode: string) => (el.dataset.mode = mode));
  const setUlt = bind((step: number) => (ultFill.style.clipPath = `inset(${100 - step * 2}% 0 0 0)`));
  const setUltReady = bindClass(ult, 'is-ready');
  const setDashCover = bindFill(dashCover, 'Y', 60);
  const setDashReady = bindClass(dash, 'is-ready');
  let dashPips: Array<(value: number) => void> = [];
  const setDashMax = bind((count: number) => {
    const fills = Array.from({ length: count }, () => h('i', 'fill'));
    dashes.replaceChildren(...fills.map((f) => h('span', 'dash', f)));
    dashPips = fills.map((f) => bindFill(f, 'X', 24));
  });
  let dashFull = 1;

  function condition(p: PlayerSnap, name: string): void {
    const standing = p.status === 'alive' || !name;
    setMode(standing ? 'alive' : p.status === 'dead' ? 'dead' : p.revive > 0 ? 'reviving' : 'downed');
    if (standing) {
      setHp(p.hp / p.maxHp);
      setHpTrail(p.hp / p.maxHp);
      setHpNumbers(p.shield >= 1 ? `${Math.ceil(p.hp)} +${Math.ceil(p.shield)}` : `${Math.ceil(p.hp)}/${Math.round(p.maxHp)}`);
      return;
    }
    const left = p.status === 'dead' ? 0 : p.revive > 0 ? p.revive : p.bleedout / BLEEDOUT_SECONDS;
    setHp(left);
    setHpTrail(left);
    setHpNumbers(p.status === 'dead' ? 'Back at the next stage' : p.revive > 0 ? 'Getting up' : `Down! Help within ${Math.ceil(p.bleedout)}`);
  }

  return {
    el,
    secondary,
    dash,
    ult,

    setHero(classId) {
      el.dataset.gem = classId;
      dashFull = CLASSES[classId].dash.cooldown;
      secondaryIcon.replaceChildren(ctx.icon(`${classId}.secondary`, 2.9));
      dashIcon.replaceChildren(ctx.icon(`${classId}.dash`, 2.9));
      ultIcon.replaceChildren(ctx.icon(`${classId}.ultimate`, 2.5));
    },

    update(p, name, ripe) {
      condition(p, name);
      setShield(p.status === 'alive' ? p.shield / p.maxHp : 0);
      setLow(p.status === 'alive' && p.hp < p.maxHp * LOW_HEALTH);
      setLevel(name ? `${name}, level ${p.level}` : `Level ${p.level}`);

      showXp(name !== '');
      setXp(p.xpNext > 0 ? p.xp / p.xpNext : 0);

      const cd = p.secondaryCd;
      setSecondaryCover(p.secondaryCdMax > 0 ? cd / p.secondaryCdMax : 0);
      setSecondaryText(cd <= 0 ? '' : cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1));
      setSecondaryReady(cd <= 0);
      setSecondaryRipe(ripe);

      setDashMax(p.dashMax);
      for (let i = 0; i < dashPips.length; i += 1) {
        dashPips[i](i < p.dashCharges ? 1 : i === p.dashCharges ? 0.92 * (1 - Math.min(1, p.dashCd / dashFull)) : 0);
      }
      setDashCover(p.dashCharges > 0 ? 0 : Math.min(1, p.dashCd / dashFull));
      setDashReady(p.dashCharges > 0);
      setUlt(Math.floor(Math.min(1, p.ult) * 50));
      setUltReady(p.ult >= 1);
    }
  };
}
