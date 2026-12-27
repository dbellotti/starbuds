export type Child = Node | string | null | undefined | false;

/** Text always goes through text nodes: player names and server messages are never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = '', ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const child of children) if (child) el.append(child);
  return el;
}

/** Writes only when the value differs from the last one. The HUD is built entirely from these. */
export function bind<T>(apply: (value: T) => void): (value: T) => void {
  let last: T | undefined;
  return (value) => {
    if (value === last) return;
    last = value;
    apply(value);
  };
}

export const bindText = (el: Element): ((value: string) => void) => bind((v) => (el.textContent = v));
export const bindClass = (el: Element, name: string): ((on: boolean) => void) => bind((v) => el.classList.toggle(name, v));
export const bindShow = (el: HTMLElement): ((on: boolean) => void) => bind((v) => (el.hidden = !v));
/** 0..1 fill via a transform, so it never triggers layout. Quantised to skip invisible changes. */
export function bindFill(el: HTMLElement, axis: 'X' | 'Y' = 'X', steps = 400): (value: number) => void {
  const write = bind((v: number) => (el.style.transform = `scale${axis}(${v / steps})`));
  return (value) => write(Math.round(Math.max(0, Math.min(1, value || 0)) * steps));
}

const NS = 'http://www.w3.org/2000/svg';
type Facet = [points: string, shade: number];

function facets(viewBox: string, className: string, list: Facet[]): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  for (const [points, shade] of list) {
    for (const [fill, opacity] of [['currentColor', 1], [shade > 0 ? '#fff' : '#14101f', Math.abs(shade)]] as const) {
      if (!opacity) continue;
      const p = document.createElementNS(NS, 'polygon');
      p.setAttribute('points', points);
      p.setAttribute('fill', fill);
      if (opacity !== 1) p.setAttribute('fill-opacity', String(opacity));
      svg.append(p);
    }
  }
  return svg;
}

/** The psi gem from the concept art: an icosahedron seen face-on. Coloured by CSS `color`. */
export function gem(className = ''): SVGSVGElement {
  return facets('0 0 20 24', `gem ${className}`, [
    ['10,0 15.5,8 4.5,8', 0.55], ['10,0 19,6 15.5,8', 0.3], ['10,0 1,6 4.5,8', 0.4],
    ['4.5,8 15.5,8 10,17.5', 0.18], ['1,6 4.5,8 1,17', 0.1], ['19,6 15.5,8 19,17', 0],
    ['4.5,8 10,17.5 1,17', 0], ['15.5,8 10,17.5 19,17', -0.2],
    ['1,17 10,17.5 10,24', -0.18], ['19,17 10,17.5 10,24', -0.36]
  ]);
}

/** Off-screen pointer: a split arrowhead aimed right. */
export function pointer(): SVGSVGElement {
  return facets('0 0 24 20', 'arrow-tip', [['24,10 6,0 10,10', 0.35], ['24,10 6,20 10,10', -0.25]]);
}
