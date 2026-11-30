/** Modal dialogs: research, spellbook, battle prompt & result, game menu. */
import { audio } from '../audio/audio';
import { SPELLS, THREAD_INFO, UNIVERSAL_THREAD, threadRequirement, type SpellDef } from '../core/data/spells';
import { PLANES } from '../core/data/terrain';
import { unitDef } from '../core/data/units';
import { researchProblem, strategicCastProblem } from '../core/actions';
import { armyPower } from '../core/ai/strategic';
import { estimateOdds } from '../core/combat/battleAI';
import { describeEngagement, type BattleOutcome, type Engagement } from '../core/engagement';
import { ownerName, terrainAt, unitName } from '../core/state';
import { canUnitStand } from '../core/movement';
import type { GameState } from '../core/types';
import { NEUTRAL } from '../core/types';
import { portrait } from '../render/portraits';
import { companionCost, hireProblem } from '../core/companions';
import { unitTooltip } from './panels';
import { heroPortrait } from './heroes';
import { COMPANION_HEROES } from '../core/heroGen';
import { h, hex, icon } from './dom';
import { I } from './icons';

export interface ModalHandle {
  close(): void;
  el: HTMLElement;
}

export function openModal(title: string, body: HTMLElement | string, buttons: { label: string; primary?: boolean; danger?: boolean; onClick?: () => void | boolean }[] = [], opts: { width?: string; onClose?: () => void; closable?: boolean } = {}): ModalHandle {
  audio.paper();
  const back = h('div', { class: 'modal-back' });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    document.removeEventListener('keydown', onKey, true);
    opts.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    // Only the topmost dialog answers Escape.
    const all = document.querySelectorAll('.modal-back');
    if (all[all.length - 1] !== back) return;
    if (e.key === 'Escape' && opts.closable !== false) {
      e.stopImmediatePropagation();
      close();
    }
  };
  document.addEventListener('keydown', onKey, true);
  const bodyEl = typeof body === 'string' ? h('div', { html: body }) : body;
  const modal = h(
    'div',
    { class: 'modal panel', style: opts.width ? { width: opts.width, maxWidth: 'calc(96 * var(--vw))' } : undefined },
    h('div', { class: 'mhead' }, h('span', { class: 'title' }, title), h('span', { class: 'spacer' }), opts.closable === false ? null : h('button', { class: 'btn icon', onclick: close }, icon(I.close))),
    h('div', { class: 'mbody scroll' }, bodyEl),
    buttons.length
      ? h(
          'div',
          { class: 'mfoot' },
          buttons.map((b) =>
            h('button', {
              class: `btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`,
              onclick: () => {
                const keep = b.onClick?.();
                if (keep !== true) close();
              },
            }, b.label),
          ),
        )
      : null,
  );
  back.appendChild(modal);
  back.addEventListener('mousedown', (e) => {
    if (e.target === back && opts.closable !== false) close();
  });
  document.getElementById('ui')!.appendChild(back);
  return { close, el: modal };
}

function orb(thread: string): HTMLElement {
  const c = hex(THREAD_INFO[thread as keyof typeof THREAD_INFO].color);
  return h('span', { class: 'orb', style: { background: `radial-gradient(circle at 35% 30%, #fff8, ${c} 45%, #0008)`, color: c } });
}

function spellRow(s: SpellDef, extra: HTMLElement | string | null, cls: string, onClick?: () => void): HTMLElement {
  return h(
    'div',
    { class: `spell ${cls}`, onclick: onClick },
    orb(s.thread),
    h('div', { class: 'col', style: { gap: '2px', flex: '1' } }, h('div', { class: 'row' }, h('span', { class: 'nm' }, s.name), h('span', { class: 'spacer' }), h('span', { class: 'tag' }, `${THREAD_INFO[s.thread].name} ${'I'.repeat(s.tier)}`)), h('span', { class: 'ds' }, s.desc), extra),
  );
}

export function researchModal(state: GameState, pid: number, onPick: (id: string) => void) {
  const p = state.players[pid];
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  body.appendChild(h('div', { class: 'muted' }, `Banked lore: ${Math.floor(p.research)}. School aptitudes: ${Object.entries(p.threads).filter(([k, v]) => v > 0 && k !== UNIVERSAL_THREAD).map(([k, v]) => `${THREAD_INFO[k as keyof typeof THREAD_INFO].name} ${v}`).join(', ') || 'none'}.`));
  const grid = h('div', { class: 'spellgrid' });
  const all = Object.values(SPELLS).filter((s) => !p.knownSpells.includes(s.id)).sort((a, b) => a.research - b.research);
  let m: ModalHandle | null = null;
  for (const s of all) {
    const prob = researchProblem(state, pid, s.id);
    const extra = h('span', { class: 'muted', style: { fontSize: '11px' } }, prob ? prob : `${s.research} lore · ${s.mana} aether · ${s.kind}`);
    grid.appendChild(spellRow(s, extra, `${prob ? 'disabled' : ''} ${p.researching === s.id ? 'current' : ''}`, () => {
      if (prob) return;
      onPick(s.id);
      m?.close();
    }));
  }
  body.appendChild(grid);
  body.appendChild(h('div', { class: 'sect-title' }, 'Known rituals'));
  const known = h('div', { class: 'blist' });
  for (const id of p.knownSpells) known.appendChild(h('span', { class: 'tag' }, SPELLS[id].name));
  body.appendChild(known);
  m = openModal('Research', body, [], { width: '780px' });
  void threadRequirement;
}

export function spellbookModal(state: GameState, pid: number, onCast: (id: string) => void) {
  const p = state.players[pid];
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  body.appendChild(h('div', { class: 'muted' }, `Aether ${Math.floor(p.mana)} · casting skill left this turn ${p.castingLeft}/${p.castingSkill}. Combat rituals are worked from the battle screen when your Luminary fights.`));
  const grid = h('div', { class: 'spellgrid' });
  let m: ModalHandle | null = null;
  const spells = p.knownSpells.map((id) => SPELLS[id]).sort((a, b) => (a.kind === b.kind ? a.mana - b.mana : a.kind === 'strategic' ? -1 : 1));
  for (const s of spells) {
    const strategic = s.kind === 'strategic';
    let problem: string | null = null;
    if (strategic) {
      problem = strategicCastProblem(state, pid, s.id, {});
      if (problem && /Choose|Target|destination/i.test(problem)) problem = null;
    } else problem = 'Combat ritual';
    const extra = h('span', { class: 'muted', style: { fontSize: '11px' } }, `${s.mana} aether${problem ? ' · ' + problem : ' · click to cast'}`);
    grid.appendChild(spellRow(s, extra, problem ? 'disabled' : '', () => {
      if (problem) return;
      onCast(s.id);
      m?.close();
    }));
  }
  body.appendChild(grid);
  m = openModal('Grimoire', body, [], { width: '780px' });
}

function armyStrip(state: GameState, unitIds: number[]): HTMLElement {
  const row = h('div', { class: 'units' });
  for (const id of unitIds) {
    const u = state.units[id];
    if (!u) continue;
    const owner = state.players[u.owner]?.color ?? 0x999999;
    row.appendChild(h('div', { class: 'ucard', style: { width: '64px' } }, h('img', { src: portrait(u.def, owner, u.race) }), h('div', { class: 'nm' }, unitName(u)), h('div', { class: 'bar' }, h('i', { style: { width: `${(u.hp / unitDef(u.def).hp) * 100}%` } }))));
  }
  return row;
}

export function battlePromptModal(state: GameState, e: Engagement, humanIsAttacker: boolean): Promise<'fight' | 'auto' | 'cancel'> {
  return new Promise((resolve) => {
    const att = state.armies[e.attackerArmyId];
    const def = e.defenderArmyId != null ? state.armies[e.defenderArmyId] : undefined;
    const ap = att ? armyPower(state, att) : 0;
    const dp = def ? armyPower(state, def) : 0;
    const odds = estimateOdds(ap, dp);
    const where = describeEngagement(state, e);
    const body = h(
      'div',
      { class: 'col', style: { gap: '12px' } },
      h('div', null, humanIsAttacker ? `Your army attacks ${where}.` : `${ownerName(state, e.attacker)} attacks your forces${e.cityId != null ? ' at ' + state.cities[e.cityId].name : ''}!`, ' ', h('span', { class: 'muted' }, `(${PLANES[e.plane].name})`)),
      h('div', { class: 'sect-title' }, `Attacker — ${ownerName(state, e.attacker)} · strength ${ap.toFixed(0)}`),
      armyStrip(state, att?.units ?? []),
      h('div', { class: 'sect-title' }, `Defender — ${ownerName(state, e.defender)} · strength ${dp.toFixed(0)}`),
      armyStrip(state, def?.units ?? []),
      h('div', null, 'Estimated odds for the attacker: ', h('b', { class: odds > 0.65 ? 'good' : odds < 0.35 ? 'bad' : 'warn' }, `${Math.round(odds * 100)}%`)),
    );
    let done = false;
    const finish = (r: 'fight' | 'auto' | 'cancel') => {
      if (done) return;
      done = true;
      resolve(r);
    };
    const buttons = [
      { label: '⚔ Fight', primary: true, onClick: () => finish('fight') },
      { label: 'Auto-resolve', onClick: () => finish('auto') },
    ];
    if (humanIsAttacker) buttons.push({ label: 'Cancel', onClick: () => finish('cancel') });
    openModal(humanIsAttacker ? 'Battle' : 'You are attacked!', body, buttons, { width: '640px', closable: humanIsAttacker, onClose: () => finish(humanIsAttacker ? 'cancel' : 'auto') });
  });
}

export function battleResultModal(state: GameState, e: Engagement, o: BattleOutcome, human: number): Promise<{ raze: boolean }> {
  return new Promise((resolve) => {
    const humanAtt = e.attacker === human;
    const won = humanAtt ? o.attackerWon : !o.attackerWon;
    const lost: string[] = [];
    const killed: string[] = [];
    for (const [id, hp] of Object.entries(o.hp)) {
      if (hp > 0) continue;
      const u = state.units[Number(id)];
      if (!u) continue;
      (u.owner === human ? lost : killed).push(unitName(u));
    }
    const city = e.cityId != null ? state.cities[e.cityId] : undefined;
    const body = h(
      'div',
      { class: 'col', style: { gap: '8px' } },
      h('div', { class: 'title', style: { fontSize: '22px', color: won ? 'var(--good)' : 'var(--bad)' } }, won ? 'Victory' : 'Defeat'),
      o.retreated ? h('div', { class: 'muted' }, `The ${o.retreated} retreated.`) : null,
      h('div', null, h('b', null, 'Your losses: '), lost.length ? lost.join(', ') : 'none'),
      h('div', null, h('b', null, 'Enemy losses: '), killed.length ? killed.join(', ') : 'none'),
      h('div', { class: 'muted' }, `${o.rounds} rounds. Survivors gain experience.`),
    );
    const buttons: { label: string; primary?: boolean; danger?: boolean; onClick?: () => void }[] = [];
    const att = state.armies[e.attackerArmyId];
    const survivors = (att?.units ?? []).filter((uid) => state.units[uid] && (o.hp[uid] ?? 1) > 0);
    const canLand = survivors.length > 0 && survivors.every((uid) => canUnitStand(unitDef(state.units[uid].def), terrainAt(state, e.plane, e.tile)));
    if (won && humanAtt && city && city.owner !== human && !canLand) {
      body.appendChild(h('div', null, `Your guns have silenced the defenders of ${city.name}. Ships cannot land \u2014 march troops in to take it.`));
      buttons.push({ label: 'Continue', primary: true, onClick: () => resolve({ raze: false }) });
    } else if (won && humanAtt && city && city.owner !== human) {
      body.appendChild(h('div', null, `${city.name} lies open before you. Occupy it, or raze it to the ground?`));
      buttons.push({ label: `Occupy ${city.name}`, primary: true, onClick: () => resolve({ raze: false }) });
      buttons.push({ label: 'Raze', danger: true, onClick: () => resolve({ raze: true }) });
    } else buttons.push({ label: 'Continue', primary: true, onClick: () => resolve({ raze: false }) });
    openModal('Battle Report', body, buttons, { width: '520px', closable: false });
    void NEUTRAL;
  });
}

export function companionModal(state: GameState, pid: number, onHire: () => boolean) {
  const p = state.players[pid];
  if (!p.companionOffer) return;
  const def = unitDef(p.companionOffer);
  const cost = companionCost(state, pid);
  const prob = hireProblem(state, pid);
  const fake = { id: -1, def: def.id, owner: pid, hp: def.hp, xp: 0, moves: def.moves };
  const body = h(
    'div',
    { class: 'row', style: { alignItems: 'flex-start', gap: '16px' } },
    COMPANION_HEROES[def.id] ? heroPortrait({ portrait: COMPANION_HEROES[def.id].portrait, name: def.name }, 150, 'big') : h('img', { src: portrait(def.id, p.color), style: { width: '150px', height: '150px', borderRadius: '10px', border: '1px solid var(--line-strong)', background: 'radial-gradient(circle at 50% 40%, #4a3828, #1a120c)' } }),
    h('div', { class: 'col', style: { gap: '8px', flex: '1' } },
      h('div', { style: { fontFamily: 'var(--italic)', fontStyle: 'italic', color: 'var(--muted)' } }, 'A visitor has been shown into the drawing room\u2026'),
      h('div', { html: unitTooltip(fake) }),
      h('div', null, 'Their price: ', h('b', { class: p.gold >= cost ? 'good' : 'bad' }, `${cost} gold`), h('span', { class: 'muted' }, ` (you have ${Math.floor(p.gold)}) · 3 gold upkeep`)),
      prob && !/gold/.test(prob) ? h('div', { class: 'bad' }, prob) : null,
    ),
  );
  openModal(def.name, body, [
    { label: `Engage for ${cost} gold`, primary: true, onClick: () => (onHire() ? undefined : true) },
    { label: 'Send them away' },
  ], { width: '640px' });
}

export function confirmModal(title: string, text: string, ok = 'OK'): Promise<boolean> {
  return new Promise((resolve) => {
    openModal(title, h('div', null, text), [
      { label: ok, primary: true, onClick: () => resolve(true) },
      { label: 'Cancel', onClick: () => resolve(false) },
    ], { onClose: () => resolve(false) });
  });
}
