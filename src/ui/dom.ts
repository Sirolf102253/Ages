/** Tiny DOM helpers — no framework. */
import { uiZoom } from './display';

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown> & { class?: string; style?: string | Partial<CSSStyleDeclaration> };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = String(v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'dataset' && typeof v === 'object') Object.assign(el.dataset, v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: HTMLElement, children: Child[]) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export function clear(el: HTMLElement): HTMLElement {
  if (tipEl && tipEl.style.display !== 'none' && el.contains(tipOwner)) hideTip();
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function icon(svg: string, cls = 'ic'): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls;
  s.innerHTML = svg;
  return s;
}

export function hex(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}

export function fmt(n: number, digits = 0): string {
  return n.toFixed(digits);
}

export function signed(n: number, digits = 0): string {
  const s = n.toFixed(digits);
  return n >= 0 ? `+${s}` : s;
}

/** Simple floating tooltip bound to elements via data-tip or tip(). */
let tipEl: HTMLDivElement | null = null;
let tipOwner: Node | null = null;
export function tip(el: HTMLElement, content: string | (() => string)) {
  el.addEventListener('mouseenter', (e) => {
    tipOwner = el;
    if (!tipEl) {
      tipEl = h('div', { class: 'tooltip' });
      document.body.appendChild(tipEl);
    }
    tipEl.innerHTML = typeof content === 'function' ? content() : content;
    tipEl.style.display = 'block';
    placeTip(e as MouseEvent);
  });
  el.addEventListener('mousemove', (e) => placeTip(e as MouseEvent));
  el.addEventListener('mouseleave', () => {
    if (tipEl) tipEl.style.display = 'none';
  });
}

function placeTip(e: MouseEvent) {
  if (!tipEl) return;
  const pad = 14;
  const r = tipEl.getBoundingClientRect();
  let x = e.clientX + pad;
  let y = e.clientY + pad;
  if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - pad;
  if (y + r.height > window.innerHeight - 8) y = e.clientY - r.height - pad;
  const z = uiZoom();
  tipEl.style.transform = `translate(${x / z}px, ${y / z}px)`;
}

export function hideTip() {
  if (tipEl) tipEl.style.display = 'none';
}
