/** Heroes on screen: painted portraits, the hero creator, the Hall of Heroes and the hero sheet. */
import {
  ATTRS, ATTR_INFO, BASE_ATTR, CREATION_MAX, CREATION_POINTS, HERO_CLASSES, HERO_CLASS_IDS, LEVEL_XP, ORIGINS, ORIGIN_IDS, SKILLS, TIER_LEVEL, heroTitle, skillsFor,
  type Attr, type Bonus, type HeroClassId, type OriginId, type SkillId,
} from '../core/data/heroes';
import { EQUIP_SLOTS, RARITY, SETS, SLOT_NAMES, itemDef, itemLevel, setPieces, type EquipSlot } from '../core/data/items';
import { itemIcon, itemIconHtml } from './itemArt';
import { ACTIVE_INFO } from '../core/data/abilities';
import { ABILITY_INFO, unitDef } from '../core/data/units';
import { PORTRAITS } from '../core/data/portraitList';
import { RACES, type RaceId } from '../core/data/races';
import {
  aiDevelopHero, equipItem, heroStats, learnSkill, newHero, raiseAttr, skillProblem, unequipItem, xpToNext, type HeroData,
} from '../core/heroes';
import { unitMaxHp } from '../core/state';
import type { Controller } from '../game/controller';
import { deleteHero, listFallen, listHeroes, saveHero, strikeHero, type HeroRecord } from '../game/hall';
import { deleteSave } from '../game/saves';
import { HERO_MODES, HERO_MODE_IDS, heroMode, type HeroMode } from '../core/heroModes';
import { clear, h, tip } from './dom';
import { confirmModal, openModal } from './modals';

export function portraitUrl(id: string | undefined): string {
  return id ? `${import.meta.env.BASE_URL}portraits/${id}.jpg` : '';
}

/** A framed painted portrait. */
export function heroPortrait(hero: Pick<HeroData, 'portrait' | 'name'> | undefined, size = 96, extra = ''): HTMLElement {
  const box = h('div', { class: `hero-portrait ${extra}`, style: { width: `${size}px`, height: `${Math.round(size * 1.25)}px` } });
  if (hero?.portrait) box.appendChild(h('img', { src: portraitUrl(hero.portrait), alt: hero.name, draggable: 'false' }));
  else box.appendChild(h('div', { class: 'hero-portrait-none' }, '?'));
  return box;
}

// ───────────────────────── describing things ─────────────────────────

export function bonusLines(b: Bonus): string[] {
  const out: string[] = [];
  const n = (v: number | undefined, label: string, suffix = '') => {
    if (v) out.push(`${v > 0 ? '+' : ''}${v}${suffix} ${label}`);
  };
  for (const a of ATTRS) n(b.attrs?.[a], ATTR_INFO[a].name);
  n(b.hp, 'HP');
  n(b.attack, 'attack');
  n(b.defense, 'defence');
  n(b.damage, 'melee strikes');
  n(b.resistance, 'resistance');
  n(b.speed, 'speed in battle');
  n(b.moves, 'movement');
  n(b.armyMoves, 'movement for the whole stack');
  if (b.armyHeal) out.push(`the stack mends ${b.armyHeal} more HP a turn`);
  if (b.ranged) out.push(`ranged attack ${b.ranged.attack} × ${b.ranged.damage}, range ${b.ranged.range} (${b.ranged.kind})`);
  n(b.rangedAttack, 'ranged attack');
  n(b.rangedDamage, 'ranged strikes');
  n(b.range, 'range');
  n(b.casting, 'casting skill');
  n(b.gold, 'gold a turn');
  n(b.lore, 'lore a turn');
  n(b.vision, 'sight');
  n(b.cityProd, 'production in a city the hero is in', '%');
  n(b.diplomacy, 'attitude with every Power');
  if (b.spellDiscount) out.push(`rituals ${b.spellDiscount}% cheaper`);
  for (const a of b.abilities ?? []) out.push(ABILITY_INFO[a].name);
  for (const a of b.actives ?? []) out.push(`${ACTIVE_INFO[a].name} (ability)`);
  for (const a of b.auras ?? []) out.push(`${AURA_NAMES[a]} aura`);
  return out;
}

const AURA_NAMES: Record<string, string> = { drill: 'Drill (+1 defence)', gunnery: 'Gunnery (+1 ranged attack for guns)', morale: 'Esprit de corps (start Inspired)', discipline: 'Discipline (no Shaken/Suppressed)', command: 'Command (+1 attack)' };

export function itemTip(id: string): string {
  const d = itemDef(id);
  const r = RARITY[d.rarity];
  const lvl = itemLevel(id);
  let html = `<div class="tt-item">${itemIconHtml(id, 72)}<div><div class="tt-title" style="color:${r.color}">${d.name}</div><div class="muted">${r.name} · ${SLOT_NAMES[d.slot === 'ring' ? 'ring1' : d.slot]}${lvl > 1 ? ` · requires level ${lvl}` : ''}${d.rarity === 5 ? ' · the only one in the world' : ''}</div>${bonusLines(d.bonus).join('<br>')}</div></div><div class="muted" style="margin-top:4px;font-style:italic">${d.desc}</div>`;
  if (d.set) {
    const s = SETS[d.set];
    html += `<div style="margin-top:6px"><b>${s.name}</b><br>${setPieces(d.set).map((p) => p.name).join(', ')}<br>2 pieces: ${s.twoDesc}<br>3 pieces: ${s.threeDesc}</div>`;
  }
  return html;
}

function skillTip(id: SkillId, rank: number, problem: string | null): string {
  const s = SKILLS[id];
  const req = s.requires?.length ? `<br>Requires ${s.requires.map((r) => SKILLS[r].name).join(', ')}.` : '';
  return `<div class="tt-title">${s.name}${s.maxRank > 1 ? ` (${rank}/${s.maxRank})` : ''}</div>${s.desc}<div class="muted">Tier ${s.tier} · from level ${TIER_LEVEL[s.tier]}${req}</div>${problem && rank < s.maxRank ? `<b class="bad">${problem}</b>` : ''}`;
}

/** Headline numbers for a hero (what the attributes and everything else add up to). */
function statLines(hero: HeroData, unitHp?: number): HTMLElement {
  const st = heroStats(hero);
  const row = (label: string, v: string | number) => h('div', { class: 'hs-stat' }, h('span', { class: 'muted' }, label), h('b', null, String(v)));
  return h('div', { class: 'hs-stats' },
    unitHp != null ? row('Health', unitHp) : row('Health bonus', `+${st.hp}`),
    row('Attack', `+${st.attack}`), row('Defence', `+${st.defense}`), row('Resistance', `+${st.resistance}`),
    row('Melee strikes', `+${st.damage}`), row('Casting skill', `+${st.casting}`),
    st.ranged ? row('Ranged', `${st.ranged.attack + st.rangedAttack} × ${st.ranged.damage + st.rangedDamage}`) : null,
    st.moves || st.armyMoves ? row('Movement', `+${st.moves}${st.armyMoves ? ` (stack +${st.armyMoves})` : ''}`) : null,
    st.auras.length ? row('Auras', st.auras.map((a) => AURA_NAMES[a].split(' (')[0]).join(', ')) : null,
  );
}

// ───────────────────────── creator ─────────────────────────

export interface CreatorOptions {
  hero?: HeroData;
  race: RaceId;
  title?: string;
  /** Called with the finished hero (already saved to the Hall). */
  onDone: (hero: HeroData, rec: HeroRecord) => void;
}

/** Design a hero: likeness, name, class and attributes. */
export function heroCreator(opts: CreatorOptions): void {
  const base = opts.hero;
  const cfg = {
    name: base?.name ?? '',
    portrait: base?.portrait ?? (PORTRAITS.find((p) => !p.hidden && p.nations.includes(opts.race)) ?? PORTRAITS[0])?.id ?? '',
    cls: (base?.cls ?? 'officer') as HeroClassId,
    origin: (base?.origin ?? 'aristocrat') as OriginId,
    spent: { str: 0, dex: 0, int: 0, cha: 0 } as Record<Attr, number>,
    sex: 'all' as 'all' | 'm' | 'f',
    mode: heroMode(base) as HeroMode,
  };
  const fixed = (a: Attr) => (HERO_CLASSES[cfg.cls].bonus[a] ?? 0) + (ORIGINS[cfg.origin].attrs[a] ?? 0);
  if (base) for (const a of ATTRS) cfg.spent[a] = Math.max(0, base.attrs[a] - BASE_ATTR - (HERO_CLASSES[base.cls].bonus[a] ?? 0) - (base.origin ? ORIGINS[base.origin].attrs[a] ?? 0 : 0));
  const body = h('div', { class: 'creator' });
  const spentTotal = () => ATTRS.reduce((s, a) => s + cfg.spent[a], 0);
  const preview = () => {
    const hr = newHero(cfg.name || 'Nameless', cfg.portrait, cfg.cls, cfg.spent, cfg.origin);
    if (cfg.mode !== 'normal') hr.mode = cfg.mode;
    return hr;
  };
  // Keep within the creation cap when the origin or calling changes.
  const clampSpent = () => {
    for (const a of ATTRS) cfg.spent[a] = Math.max(0, Math.min(cfg.spent[a], CREATION_MAX - BASE_ATTR));
  };
  const render = () => {
    clear(body);
    // Likeness and name.
    const left = h('div', { class: 'col creator-left' });
    const nameInp = h('input', { type: 'text', value: cfg.name, maxlength: '28', placeholder: 'Name, with any title' }) as HTMLInputElement;
    nameInp.addEventListener('input', () => (cfg.name = nameInp.value));
    left.append(heroPortrait({ portrait: cfg.portrait, name: cfg.name }, 200, 'big'), h('div', { class: 'field' }, h('label', null, 'Name'), nameInp));
    const filt = h('div', { class: 'seg' }, (['all', 'f', 'm'] as const).map((sx) => h('button', { class: `btn small ${cfg.sex === sx ? 'active' : ''}`, onclick: () => { cfg.sex = sx; render(); } }, sx === 'all' ? 'All' : sx === 'f' ? 'Women' : 'Men')));
    const grid = h('div', { class: 'portrait-grid scroll' });
    // The nation's own faces first, then everyone else's.
    const shown = PORTRAITS.filter((p) => !p.hidden && (cfg.sex === 'all' || p.sex === cfg.sex));
    const own = shown.filter((p) => p.nations.includes(opts.race));
    const rest = shown.filter((p) => !p.nations.includes(opts.race));
    const add = (list: typeof PORTRAITS) => {
      for (const p of list) grid.appendChild(h('img', { src: portraitUrl(p.id), class: cfg.portrait === p.id ? 'sel' : '', loading: 'lazy', onclick: () => { cfg.portrait = p.id; render(); } }));
    };
    if (own.length) {
      grid.appendChild(h('div', { class: 'portrait-sect' }, `Of ${RACES[opts.race].name}`));
      add(own);
      grid.appendChild(h('div', { class: 'portrait-sect' }, 'From elsewhere'));
    }
    add(rest);
    left.append(h('div', { class: 'field' }, h('label', null, 'Likeness'), filt), grid);

    // Origin and calling.
    const attrText = (b: Partial<Record<Attr, number>>) => ATTRS.filter((a) => b[a]).map((a) => `+${b[a]} ${ATTR_INFO[a].short}`).join(', ');
    const mid = h('div', { class: 'col creator-mid' }, h('div', { class: 'sect-title' }, 'Origin'));
    const og = h('div', { class: 'origin-grid' });
    for (const id of ORIGIN_IDS) {
      const o = ORIGINS[id];
      const chip = h('div', { class: `origin-chip ${cfg.origin === id ? 'sel' : ''}`, onclick: () => { cfg.origin = id; clampSpent(); render(); } }, h('b', null, o.name), h('span', { class: 'muted' }, attrText(o.attrs)));
      tip(chip, `<div class="tt-title">${o.name}</div>${o.desc}<br>${attrText(o.attrs)} · ${o.gift}`);
      og.appendChild(chip);
    }
    const oSel = ORIGINS[cfg.origin];
    mid.append(og, h('div', { class: 'creator-note' }, h('i', null, oSel.desc), h('div', null, `${attrText(oSel.attrs)} · ${oSel.gift}`)));
    mid.appendChild(h('div', { class: 'sect-title' }, 'Calling'));
    const cg = h('div', { class: 'class-grid' });
    for (const id of HERO_CLASS_IDS) {
      const c = HERO_CLASSES[id];
      cg.appendChild(h('div', { class: `class-card ${cfg.cls === id ? 'sel' : ''}`, onclick: () => { cfg.cls = id; clampSpent(); render(); } },
        h('div', { class: 'row' }, h('b', null, c.name), h('span', { class: 'muted', style: { marginLeft: 'auto', fontSize: '10px' } }, attrText(c.bonus))),
        h('div', { class: 'muted', style: { fontStyle: 'italic', fontSize: '11px' } }, c.tagline)));
    }
    const cSel = HERO_CLASSES[cfg.cls];
    mid.append(cg, h('div', { class: 'creator-note' }, cSel.desc, h('div', { class: 'muted', style: { marginTop: '3px' } }, `Begins with ${SKILLS[cSel.starting].name}: ${SKILLS[cSel.starting].desc}`), h('div', { class: 'muted' }, `Rises from ${heroTitle(cfg.cls, 1)} to ${heroTitle(cfg.cls, 20)}.`)));

    // Attributes.
    const right = h('div', { class: 'col creator-right' }, h('div', { class: 'sect-title' }, `Attributes — ${CREATION_POINTS - spentTotal()} to spend`));
    const hero = preview();
    for (const a of ATTRS) {
      const v = hero.attrs[a];
      const cls = fixed(a);
      const row = h('div', { class: 'attr-row' },
        h('div', { class: 'col' }, h('b', null, ATTR_INFO[a].name), h('span', { class: 'muted', style: { fontSize: '11px' } }, ATTR_INFO[a].desc)),
        h('button', { class: 'btn small', disabled: cfg.spent[a] <= 0, onclick: () => { cfg.spent[a]--; render(); } }, '−'),
        h('b', { class: 'attr-val' }, String(v)),
        h('button', { class: 'btn small', disabled: spentTotal() >= CREATION_POINTS || v >= CREATION_MAX + cls, onclick: () => { cfg.spent[a]++; render(); } }, '+'));
      right.appendChild(row);
    }
    right.append(h('div', { class: 'sect-title' }, 'In the field'), statLines(hero));
    // Tinman, Bronzeman, Ironman: the stakes, chosen once and for good.
    right.append(h('div', { class: 'sect-title' }, 'Stakes'),
      h('div', { class: 'seg mode-seg' }, HERO_MODE_IDS.map((m) => h('button', { class: `btn small ${cfg.mode === m ? 'active' : ''}`, onclick: () => { cfg.mode = m; render(); } }, modeBadge(m, true) ?? HERO_MODES[m].name))),
      h('div', { class: 'creator-note' }, HERO_MODES[cfg.mode].desc, h('div', { class: 'muted', style: { marginTop: '3px' } }, 'Chosen once: a hero keeps their stakes for life.')));
    body.append(left, mid, right);
  };
  render();
  openModal(opts.title ?? 'A New Hero', body, [
    {
      label: 'Enter the Hall of Heroes',
      primary: true,
      onClick: () => {
        if (!cfg.name.trim()) {
          cfg.name = 'The Nameless';
        }
        const hero = preview();
        if (base?.recordId) hero.recordId = base.recordId;
        const rec = saveHero(hero, opts.race, base?.recordId);
        opts.onDone(rec.hero, rec);
      },
    },
    { label: 'Cancel' },
  ], { width: '1180px' });
}

// ───────────────────────── the Hall ─────────────────────────

export function heroSummary(hero: HeroData): string {
  return `${heroTitle(hero.cls, hero.level)} · level ${hero.level} ${HERO_CLASSES[hero.cls].name}${hero.origin ? `, ${ORIGINS[hero.origin].name}` : ''}${hero.mode && hero.mode !== 'normal' ? ` · ${HERO_MODES[hero.mode].name}` : ''}`;
}

/** A small plate for a Tinman, Bronzeman or Ironman (none for a normal hero, unless `always`). */
export function modeBadge(mode: HeroMode | undefined, always = false): HTMLElement | null {
  const m = mode ?? 'normal';
  if (m === 'normal' && !always) return null;
  const el = h('span', { class: `mode-badge ${m}` }, HERO_MODES[m].name);
  tip(el, `<div class="tt-title">${HERO_MODES[m].name}</div>${HERO_MODES[m].desc}`);
  return el;
}

/** Browse the Hall; with `pick`, choose a hero for a game. */
export function hallModal(opts: { race: RaceId; pick?: (rec: HeroRecord) => void }): void {
  const body = h('div', { class: 'hall' });
  let handle: { close(): void } | null = null;
  const render = () => {
    clear(body);
    const list = listHeroes();
    if (!list.length) body.appendChild(h('div', { class: 'muted' }, 'The Hall stands empty. Design a hero, and they will return here after every game, richer in experience.'));
    for (const rec of list) {
      const hr = rec.hero;
      const items = EQUIP_SLOTS.map((s) => hr.items[s]).filter(Boolean).length;
      const away = rec.field;
      body.appendChild(h('div', { class: 'hall-row' },
        heroPortrait(hr, 64),
        h('div', { class: 'col', style: { flex: '1', gap: '2px' } }, h('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('b', { class: 'title' }, hr.name), modeBadge(hr.mode)),
          h('span', { class: 'muted' }, `${heroSummary(hr).replace(/ · (Tinman|Bronzeman|Ironman)$/, '')} · ${rec.games} game${rec.games === 1 ? '' : 's'}, ${rec.victories} victor${rec.victories === 1 ? 'y' : 'ies'}${items ? ` · ${items} item${items > 1 ? 's' : ''}` : ''}`),
          h('span', { class: 'muted', style: { fontSize: '11px' } }, ATTRS.map((a) => `${ATTR_INFO[a].short} ${hr.attrs[a]}`).join(' · ')),
          away ? h('span', { class: 'warn', style: { fontSize: '12px' } }, `In the field: ${away.what}. An Ironman sees one war through before the next.`) : null),
        opts.pick ? h('button', { class: 'btn primary', disabled: !!away, title: away ? 'Away in a war not yet decided' : '', onclick: () => { opts.pick!(rec); handle?.close(); } }, 'Choose') : null,
        away ? h('button', { class: 'btn small danger', onclick: async () => {
          if (!(await confirmModal('Give up the war?', `${hr.name} will not come home from ${away.what}: they are struck from the Hall and remembered among the Fallen.`, 'Give it up'))) return;
          strikeHero(rec.id, `a war given up: ${away.what}`);
          if (away.slot === 'empire') void import('./empire').then((m) => m.clearEmpire());
          else deleteSave(away.slot);
          render();
        } }, 'Give up') : h('button', { class: 'btn small danger', onclick: async () => { if (await confirmModal('Strike from the Hall?', `${hr.name} will be forgotten for ever.`, 'Forget them')) { deleteHero(rec.id); render(); } } }, 'Forget')));
    }
    // The Fallen: Ironmen who did not come home.
    const fallen = listFallen();
    if (fallen.length) {
      body.appendChild(h('div', { class: 'sect-title' }, 'The Fallen'));
      for (const f of fallen) {
        body.appendChild(h('div', { class: 'hall-row fallen' },
          heroPortrait(f.hero, 48),
          h('div', { class: 'col', style: { flex: '1', gap: '2px' } },
            h('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('b', { class: 'title' }, f.hero.name), modeBadge(f.hero.mode)),
            h('span', { class: 'muted' }, `${heroTitle(f.hero.cls, f.hero.level)}, level ${f.hero.level} · ${f.games} game${f.games === 1 ? '' : 's'}, ${f.victories} victor${f.victories === 1 ? 'y' : 'ies'}`),
            h('span', { class: 'muted', style: { fontSize: '12px', fontStyle: 'italic' }, title: `Struck from the Hall ${new Date(f.fell).toLocaleDateString()}` }, `Lost in ${f.where}.`))));
      }
    }
  };
  render();
  handle = openModal('The Hall of Heroes', body, [
    { label: 'Design a new hero', primary: !listHeroes().length, onClick: () => { heroCreator({ race: opts.race, onDone: (_h, rec) => { if (opts.pick) { opts.pick(rec); handle?.close(); } else render(); } }); return true; } },
    { label: 'Close' },
  ], { width: '760px' });
}

// ───────────────────────── in game ─────────────────────────

/** The player's heroes, the Luminary first. */
export function myHeroes(c: Controller): number[] {
  const asc = c.me.ascendantId;
  return Object.values(c.state.units).filter((u) => u.owner === c.human && u.hero).sort((a, b) => (a.id === asc ? -1 : b.id === asc ? 1 : a.id - b.id)).map((u) => u.id);
}

export function heroesNeedAttention(c: Controller): boolean {
  return myHeroes(c).some((id) => {
    const hr = c.state.units[id].hero!;
    return hr.attrPoints > 0 || hr.skillPoints > 0;
  }) || (c.me.vault.length > 0 && myHeroes(c).length > 0);
}

/** The hero sheet: attributes, skills and equipment of one of your heroes. */
export function heroSheet(c: Controller, unitId?: number): void {
  const ids = myHeroes(c);
  if (!ids.length) {
    c.prompter.banner('You have no heroes in your service.');
    return;
  }
  let cur = unitId != null && ids.includes(unitId) ? unitId : ids[0];
  const body = h('div', { class: 'sheet' });
  const done = () => {
    c.view.sync();
    c.changed();
    render();
  };
  const render = () => {
    clear(body);
    const u = c.state.units[cur];
    if (!u?.hero) return;
    const hero = u.hero;
    // Tabs for each hero.
    if (ids.length > 1) {
      body.appendChild(h('div', { class: 'sheet-tabs' }, ids.map((id) => {
        const hr = c.state.units[id].hero!;
        const t = h('div', { class: `sheet-tab ${id === cur ? 'sel' : ''}`, onclick: () => { cur = id; render(); } }, heroPortrait(hr, 36), h('span', null, hr.name), hr.attrPoints || hr.skillPoints ? h('span', { class: 'dot-badge' }) : null);
        return t;
      })));
    }
    const grid = h('div', { class: 'sheet-grid' });
    // Character.
    const next = xpToNext(hero);
    const xpPct = next ? ((hero.xp - LEVEL_XP[hero.level]) / (LEVEL_XP[hero.level + 1] - LEVEL_XP[hero.level])) * 100 : 100;
    const left = h('div', { class: 'col', style: { gap: '8px' } },
      heroPortrait(hero, 170, 'big'),
      h('div', { class: 'title', style: { fontSize: '18px' } }, hero.name),
      h('div', { class: 'muted' }, `${heroSummary(hero)} · ${unitDef(u.def).name}`),
      h('div', { class: 'bar xp' }, h('i', { style: { width: `${xpPct}%` } })),
      h('div', { class: 'muted', style: { fontSize: '11px' } }, next ? `${hero.xp} XP · ${next} to level ${hero.level + 1}` : `${hero.xp} XP · the height of their powers`),
      h('div', { class: 'sect-title' }, hero.attrPoints ? `Attributes — ${hero.attrPoints} to spend` : 'Attributes'),
    );
    const st = heroStats(hero);
    for (const a of ATTRS) {
      const extra = st.attrs[a] - hero.attrs[a];
      const row = h('div', { class: 'attr-row' }, h('b', { style: { flex: '1' } }, ATTR_INFO[a].name), h('b', { class: 'attr-val' }, String(st.attrs[a])), extra ? h('span', { class: 'good', style: { fontSize: '11px' } }, `(+${extra})`) : null,
        hero.attrPoints ? h('button', { class: 'btn small', onclick: () => { raiseAttr(hero, a); done(); } }, '+') : null);
      tip(row, `<div class="tt-title">${ATTR_INFO[a].name}</div>${ATTR_INFO[a].desc}`);
      left.appendChild(row);
    }
    left.append(statLines(hero, unitMaxHp(u)));
    if (hero.attrPoints || hero.skillPoints) left.appendChild(h('button', { class: 'btn small', onclick: () => { aiDevelopHero(c.state.rng, hero); done(); } }, 'Spend points for me'));

    // Skills.
    const mid = h('div', { class: 'col', style: { gap: '6px' } }, h('div', { class: 'sect-title' }, hero.skillPoints ? `Skills — ${hero.skillPoints} point${hero.skillPoints > 1 ? 's' : ''} to spend` : 'Skills'));
    const groups: [string, (s: (typeof SKILLS)[SkillId]) => boolean][] = [
      [`${HERO_CLASSES[hero.cls].name}: tier I`, (s) => s.cls === hero.cls && s.tier === 1],
      [`Tier II · level ${TIER_LEVEL[2]}`, (s) => s.cls === hero.cls && s.tier === 2],
      [`Tier III · level ${TIER_LEVEL[3]}`, (s) => s.cls === hero.cls && s.tier === 3],
      ['General', (s) => s.cls === 'any'],
    ];
    for (const [label, f] of groups) {
      const row = h('div', { class: 'skill-row' });
      for (const s of skillsFor(hero.cls).filter(f)) {
        const rank = hero.skills[s.id] ?? 0;
        const prob = skillProblem(hero, s.id);
        const can = !prob;
        const tile = h('div', { class: `skill ${rank ? 'learned' : ''} ${can ? 'can' : ''} ${!rank && prob && !/points|mastered/.test(prob) ? 'locked' : ''}`, onclick: () => { if (can) { learnSkill(hero, s.id); done(); } } },
          h('span', null, s.name), s.maxRank > 1 ? h('span', { class: 'pips' }, Array.from({ length: s.maxRank }, (_, i) => h('i', { class: i < rank ? 'on' : '' }))) : null);
        tip(tile, skillTip(s.id, rank, prob));
        row.appendChild(tile);
      }
      mid.append(h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '4px' } }, label), row);
    }

    // Equipment and strongroom.
    const right = h('div', { class: 'col', style: { gap: '6px' } }, h('div', { class: 'sect-title' }, 'Equipment'));
    const slots = h('div', { class: 'equip-grid' });
    for (const s of EQUIP_SLOTS) {
      const id = hero.items[s];
      const el = h('div', { class: `equip-slot ${id ? 'full' : ''}`, onclick: () => { if (id) { unequipItem(c.state, c.human, u.id, s as EquipSlot); done(); } } },
        id ? itemIcon(id, 40) : h('div', { class: 'item-icon empty' }),
        h('div', { class: 'col', style: { minWidth: '0' } },
          h('span', { class: 'muted', style: { fontSize: '10px' } }, SLOT_NAMES[s]),
          id ? h('span', { style: { color: RARITY[itemDef(id).rarity].color } }, itemDef(id).name) : h('span', { class: 'muted' }, '—')));
      if (id) tip(el, itemTip(id) + '<div class="muted">Click to take it off.</div>');
      slots.appendChild(el);
    }
    right.appendChild(slots);
    for (const [set, n] of Object.entries(st.sets)) right.appendChild(h('div', { class: 'good', style: { fontSize: '12px' } }, `${SETS[set as keyof typeof SETS].name}: ${n}/3`));
    right.appendChild(h('div', { class: 'sect-title' }, `Strongroom${c.me.vault.length ? ` — ${c.me.vault.length}` : ''}`));
    const vault = h('div', { class: 'vault scroll' });
    if (!c.me.vault.length) vault.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Empty. Relics are found in ruins and among the spoils of beaten monsters.'));
    for (const id of [...new Set(c.me.vault)]) {
      const count = c.me.vault.filter((x) => x === id).length;
      const d = itemDef(id);
      const tooLow = hero.level < itemLevel(id);
      const el = h('div', { class: `vault-item ${tooLow ? 'off' : ''}`, onclick: () => { if (tooLow) return; equipItem(c.state, c.human, u.id, id); done(); } },
        itemIcon(id, 30),
        h('span', { style: { color: RARITY[d.rarity].color } }, d.name), count > 1 ? h('span', { class: 'muted' }, ` ×${count}`) : null,
        h('span', { class: 'muted', style: { marginLeft: 'auto', fontSize: '10px' } }, tooLow ? `level ${itemLevel(id)}` : SLOT_NAMES[d.slot === 'ring' ? 'ring1' : d.slot]));
      tip(el, itemTip(id) + (tooLow ? `<b class="bad">${hero.name} must reach level ${itemLevel(id)} to wield it.</b>` : '<div class="muted">Click to put it on.</div>'));
      vault.appendChild(el);
    }
    right.appendChild(vault);
    grid.append(left, mid, right);
    body.appendChild(grid);
  };
  render();
  openModal('Heroes', body, [{ label: 'Close' }], { width: '1180px' });
}

