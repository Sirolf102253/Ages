/** The Foreign Office: relations with the other Powers, and their offers and demands. */
import { RACES } from '../core/data/races';
import {
  answerProposal, attitude, attitudeLabel, declareWarAction, hasMet, militaryPower, proposePeace, relation, sendGift, TRUCE_TURNS,
  type DiploResult, type Proposal,
} from '../core/diplomacy';
import type { Controller } from '../game/controller';
import { portrait } from '../render/portraits';
import { clear, h, hex, tip } from './dom';
import { confirmModal, openModal } from './modals';
import { heroPortrait } from './heroes';
import { rules } from '../core/campaign';
import { FACTION_TRAITS } from '../core/data/factions';

function strengthWord(mine: number, theirs: number): { text: string; cls: string } {
  const r = theirs / Math.max(1, mine);
  if (r > 1.6) return { text: 'Far stronger', cls: 'bad' };
  if (r > 1.15) return { text: 'Stronger', cls: 'warn' };
  if (r > 0.87) return { text: 'Evenly matched', cls: 'muted' };
  if (r > 0.6) return { text: 'Weaker', cls: 'good' };
  return { text: 'Far weaker', cls: 'good' };
}

function reputationWord(r: number): string {
  return r >= 70 ? 'Honourable' : r >= 45 ? 'Respectable' : r >= 25 ? 'Untrustworthy' : 'Perfidious';
}

function leaderImg(c: Controller, pid: number, size = 84): HTMLElement {
  const p = c.state.players[pid];
  const hero = (p.ascendantId != null ? c.state.units[p.ascendantId]?.hero : undefined) ?? p.luminary;
  if (hero?.portrait) {
    const el = heroPortrait(hero, Math.round(size * 0.8));
    el.style.borderColor = hex(p.color);
    return el;
  }
  return h('img', {
    class: 'diplo-portrait',
    src: portrait('ascendant', p.color, p.race),
    style: { width: `${size}px`, height: `${size}px`, borderColor: hex(p.color) },
  });
}

export function diplomacyModal(c: Controller): void {
  if (!rules(c.state).diplomacy) {
    openModal('The Foreign Office', h('div', null, 'The ambassadors have been recalled. In this chapter there is only war.'), [{ label: 'Close' }], { width: '480px' });
    return;
  }
  const body = h('div', { class: 'diplo' });
  const status = h('div', { class: 'diplo-status muted' }, ' ');
  const say = (r: DiploResult) => {
    status.className = `diplo-status ${r.ok ? 'good' : 'bad'}`;
    status.textContent = r.ok ? r.text : r.reason;
    render();
  };
  const render = () => {
    clear(body);
    const s = c.state;
    const me = c.me;
    const myPower = militaryPower(s, me.id);
    body.appendChild(
      h('div', { class: 'diplo-self muted' },
        `Your standing among the Powers: `, h('b', null, `${reputationWord(me.reputation)} (${me.reputation})`),
        ' · Treasury ', h('b', null, `${Math.floor(me.gold)} gold`)),
    );
    for (const q of s.players) {
      if (q.id === me.id) continue;
      const met = hasMet(s, me.id, q.id);
      const row = h('div', { class: `diplo-row ${q.alive ? '' : 'dead'}` });
      if (!met) {
        row.append(h('div', { class: 'diplo-portrait unknown' }, '?'), h('div', { class: 'col' }, h('b', null, 'An unknown Power'), h('span', { class: 'muted' }, 'Your agents have yet to make contact.')));
        body.appendChild(row);
        continue;
      }
      const rel = relation(s, me.id, q.id)!;
      const war = rel.stance === 'war';
      const truce = !war && s.turn < rel.truceUntil ? rel.truceUntil - s.turn : 0;
      const att = q.isAI ? attitude(s, q, me) : null;
      const str = strengthWord(myPower, militaryPower(s, q.id));
      const info = h('div', { class: 'col diplo-info' },
        h('div', { class: 'row' }, h('b', { style: { color: hex(q.color) } }, q.name), h('span', { class: 'muted' }, ` ${q.title}`)),
        h('div', { class: 'muted' }, RACES[q.race].name),
        h('div', { class: 'row diplo-tags' },
          h('span', { class: `tag stance ${war ? 'war' : 'peace'}` }, war ? `At war (${s.turn - rel.since} seasons)` : truce ? `Treaty · binds ${truce} more` : 'At peace'),
          q.alive ? h('span', { class: `tag ${str.cls}` }, str.text) : h('span', { class: 'tag bad' }, 'Destroyed'),
          att != null && q.alive ? h('span', { class: 'tag' }, `Attitude: ${attitudeLabel(att)}`) : null,
          h('span', { class: 'tag' }, `Reputation: ${reputationWord(q.reputation)}`),
          ...FACTION_TRAITS[q.race].map((t) => {
            const el = h('span', { class: 'tag trait-tag' }, t.name);
            tip(el, `<div class="tt-title">${t.name}</div>${t.desc}`);
            return el;
          }),
          q.greatWork >= 0 ? h('span', { class: 'tag bad' }, 'Working the Great Work!') : null,
        ),
      );
      if (att != null) tip(info.querySelector('.diplo-tags') as HTMLElement, `<div class="tt-title">What ${q.name} thinks of you: ${att}</div>Faction sympathies, your reputation, gifts, shared borders, war and the Great Work all colour it.`);
      const actions = h('div', { class: 'col diplo-actions' });
      if (q.alive && war) {
        const gold = h('select', null, ...[0, 50, 100, 200, 400].filter((g) => g <= me.gold).map((g) => h('option', { value: String(g) }, g ? `+${g} gold` : 'No payment')));
        actions.append(
          h('div', { class: 'row' }, gold,
            h('button', { class: 'btn primary', onclick: () => say(c.diplo((st) => proposePeace(st, me.id, q.id, Number((gold as HTMLSelectElement).value)))) }, 'Propose peace')),
        );
      } else if (q.alive) {
        const gift = h('select', null, ...[25, 50, 100, 250].filter((g) => g <= me.gold).map((g) => h('option', { value: String(g) }, `${g} gold`)));
        actions.append(
          h('div', { class: 'row' }, gift,
            h('button', { class: 'btn', disabled: me.gold < 25, onclick: () => say(c.diplo((st) => sendGift(st, me.id, q.id, Number((gift as HTMLSelectElement).value)))) }, 'Send gift')),
          h('button', {
            class: 'btn danger',
            onclick: async () => {
              const warn = truce ? `Your treaty with ${q.name} binds for ${truce} more seasons. Breaking it will cost you dearly in reputation, and every Power will remember.` : `Declare war on ${q.name}? Every Power you know will hear of it.`;
              if (await confirmModal('Declare war', warn, 'Declare war')) say(c.diplo((st) => declareWarAction(st, me.id, q.id)));
            },
          }, truce ? 'Break treaty' : 'Declare war'),
        );
      }
      row.append(leaderImg(c, q.id), info, actions);
      body.appendChild(row);
    }
    body.appendChild(status);
  };
  render();
  openModal('The Foreign Office', body, [{ label: 'Close' }], { width: '880px' });
}

/** Ask the human about each pending offer or demand, one after another. */
export function proposalsModal(c: Controller): void {
  const next = (): void => {
    const pr: Proposal | undefined = c.state.proposals.find((x) => x.to === c.human);
    if (!pr) return;
    const from = c.state.players[pr.from];
    const text =
      pr.kind === 'peace'
        ? `${from.name}, ${from.title}, sends an envoy under a white flag. They propose an end to the war, and a treaty binding both Powers for ${TRUCE_TURNS} seasons.`
        : `${from.name}, ${from.title}, demands a tribute of ${pr.gold} gold, "as a token of your continued friendship". Refuse, and their armies will march.`;
    const body = h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '16px' } },
      leaderImg(c, pr.from, 120),
      h('div', { class: 'col', style: { gap: '10px', flex: '1' } },
        h('div', { class: 'dispatch-head' }, pr.kind === 'peace' ? 'An Offer of Peace' : 'A Demand for Tribute'),
        h('div', null, text),
        pr.kind === 'tribute' ? h('div', { class: 'muted' }, `Your treasury holds ${Math.floor(c.me.gold)} gold.`) : null,
      ),
    );
    let answered = false;
    const answer = (yes: boolean) => {
      answered = true;
      const r = c.diplo((st) => answerProposal(st, pr.id, yes));
      if (r.ok) c.prompter.banner(r.text);
      setTimeout(next, 250);
    };
    openModal(pr.kind === 'peace' ? 'Envoy' : 'Ultimatum', body, pr.kind === 'peace'
      ? [{ label: 'Accept peace', primary: true, onClick: () => answer(true) }, { label: 'Fight on', danger: true, onClick: () => answer(false) }]
      : [{ label: `Pay ${pr.gold} gold`, primary: true, onClick: () => answer(true) }, { label: 'Refuse', danger: true, onClick: () => answer(false) }],
    { width: '640px', closable: false, onClose: () => { if (!answered) setTimeout(next, 250); } });
  };
  setTimeout(next, 500);
}
