import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GamepadInput } from '../src/input/gamepad';

test('the d-pad takes the card lying that way whether or not the game waits, and walks menus otherwise', () => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons };
  const real = { window: globalThis.window, document: globalThis.document, navigator: globalThis.navigator, raf: globalThis.requestAnimationFrame };
  const stub = (name: string, value: unknown): void => void Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  stub('window', new EventTarget());
  stub('document', { hasFocus: () => true });
  stub('navigator', { getGamepads: () => [pad] });
  stub('requestAnimationFrame', () => 1);
  try {
    let playing = false;
    let drafting = false;
    const seen: string[] = [];
    const input = new GamepadInput(() => playing, (action) => seen.push(action), () => undefined, () => drafting);
    const press = (): string[] => {
      seen.length = 0;
      for (const button of [14, 12, 15, 13]) {
        buttons[button].pressed = true;
        input.poll();
        buttons[button].pressed = false;
        input.poll();
      }
      return [...seen];
    };
    assert.deepEqual(press(), ['nav-left', 'nav-up', 'nav-right', 'nav-down']);
    drafting = true;
    assert.deepEqual(press(), ['card1', 'card2', 'card3', 'reroll']);
    playing = true;
    drafting = false;
    assert.deepEqual(press(), ['card1', 'card2', 'card3', 'reroll']);
  } finally {
    stub('window', real.window);
    stub('document', real.document);
    stub('navigator', real.navigator);
    stub('requestAnimationFrame', real.raf);
  }
});
