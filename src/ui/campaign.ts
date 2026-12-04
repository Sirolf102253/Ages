/** Campaign screens: choosing a campaign, its chapters and hero, and the newspaper briefing before each chapter. */
import { CAMPAIGNS, campaignDef, crossings, type CampaignDef, type ChapterDef } from '../core/data/campaigns';
import { RACES } from '../core/data/races';
import { unitDef } from '../core/data/units';
import { seasonsTo, turnDate } from '../core/calendar';
import { chapterGame, chapterUnlocked, progressOf, saveProgress } from '../game/campaigns';
import { getHero } from '../game/hall';
import { clear, h } from './dom';
import { hallModal, heroCreator, heroPortrait, heroSummary } from './heroes';
import { openModal, type ModalHandle } from './modals';
import type { MenuHooks } from './menu';

const WORLDS = ['The Surface', 'The Hollow Earth', 'The Aether'];
const TAB_KEY = 'ages.campaignWorld';

/** All campaigns, with progress, under the world each nation calls home. */
export function campaignsModal(hooks: MenuHooks): void {
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  let m: ModalHandle | null = null;
  let world = 0;
  try {
    world = Math.max(0, Math.min(2, Number(localStorage.getItem(TAB_KEY) ?? 0) || 0));
  } catch {
    /* ignore */
  }
  const render = () => {
    clear(body);
    body.appendChild(h('div', { class: 'tabs', style: { marginBottom: '2px' } },
      ...WORLDS.map((w, i) => {
        const n = CAMPAIGNS.filter((c) => RACES[c.faction].plane === i).length;
        return h('button', { class: `tab ${i === world ? 'active' : ''}`, onclick: () => {
          world = i;
          try {
            localStorage.setItem(TAB_KEY, String(i));
          } catch {
            /* ignore */
          }
          render();
        } }, `${w} (${n})`);
      })));
    for (const c of CAMPAIGNS) {
      if (RACES[c.faction].plane !== world) continue;
      const pr = progressOf(c.id);
      const done = pr.completed.length;
      body.appendChild(h('div', { class: 'campaign-row' },
        h('div', { class: 'col', style: { flex: '1', gap: '4px' } },
          h('div', { class: 'row', style: { gap: '10px', alignItems: 'baseline' } }, h('b', { class: 'title', style: { fontSize: '18px' } }, c.name), h('span', { class: 'muted' }, `${RACES[c.faction].name} · ${c.chapters[0].date} – ${c.chapters[c.chapters.length - 1].date}`)),
          h('div', { style: { fontSize: '13px', lineHeight: '1.5' } }, c.summary),
          h('div', { class: 'muted', style: { fontSize: '12px' } }, `${done} of ${c.chapters.length} chapters won`)),
        h('button', { class: 'btn primary', onclick: () => { m?.close(); campaignScreen(hooks, c.id); } }, done ? 'Continue' : 'Begin')));
    }
  };
  render();
  m = openModal('Campaigns', body, [{ label: 'Close' }], { width: '820px' });
}

/** One campaign: its hero and chapters. */
export function campaignScreen(hooks: MenuHooks, id: string): void {
  const c = campaignDef(id);
  if (!c) return;
  const body = h('div', { class: 'col', style: { gap: '12px' } });
  let m: ModalHandle | null = null;
  const render = () => {
    clear(body);
    const pr = progressOf(id);
    const rec = pr.heroId ? getHero(pr.heroId) : undefined;
    // The campaign hero.
    const pick = (heroId: string) => {
      saveProgress(id, { ...progressOf(id), heroId });
      render();
    };
    body.appendChild(h('div', { class: 'hero-pick' },
      heroPortrait(rec?.hero, 64),
      h('div', { class: 'col', style: { flex: '1', gap: '4px' } },
        h('b', null, rec ? rec.hero.name : 'No hero chosen'),
        h('span', { class: 'muted', style: { fontSize: '12px' } }, rec ? `${heroSummary(rec.hero)} · leads ${RACES[c.faction].name} through this campaign, and grows with every chapter` : 'Choose a hero from the Hall or design one; they carry their experience, skills and equipment from chapter to chapter.')),
      h('button', { class: 'btn small', onclick: () => heroCreator({ race: c.faction, onDone: (_h, r) => pick(r.id) }) }, 'Design…'),
      h('button', { class: 'btn small', onclick: () => hallModal({ race: c.faction, pick: (r) => pick(r.id) }) }, 'From the Hall…')));
    // Chapters on the timeline.
    const list = h('div', { class: 'chapters' });
    c.chapters.forEach((ch, i) => {
      const won = pr.completed.includes(ch.id);
      const open = chapterUnlocked(id, i);
      const cross = crossings(id, ch.year).filter((x) => x.chapter.title === ch.title);
      list.appendChild(h('div', { class: `chapter ${won ? 'won' : ''} ${open ? '' : 'locked'}` },
        h('div', { class: 'chapter-date' }, ch.date),
        h('div', { class: 'col', style: { flex: '1', gap: '2px' } },
          h('b', null, `${i + 1}. ${ch.title}`),
          h('span', { class: 'muted', style: { fontSize: '12px' } }, ch.newRules[0]),
          cross.length ? h('span', { class: 'crossing' }, `Also told in ${cross.map((x) => x.campaign.name).join(', ')}, from the other side.`) : null),
        won ? h('span', { class: 'good' }, '✔ Won') : null,
        h('button', { class: `btn ${open && !won ? 'primary' : ''}`, disabled: !open, onclick: () => briefingModal(hooks, c, ch, () => m?.close()) }, won ? 'Play again' : open ? 'Read the dispatch' : 'Locked')));
    });
    body.appendChild(list);
  };
  render();
  m = openModal(c.name, body, [{ label: 'Back', onClick: () => { setTimeout(() => campaignsModal(hooks), 0); } }], { width: '860px' });
}

/** The chapter's briefing, as the morning paper. */
export function briefingModal(hooks: MenuHooks, c: CampaignDef, ch: ChapterDef, closeParent: () => void): void {
  const pr = progressOf(c.id);
  const rec = pr.heroId ? getHero(pr.heroId) : undefined;
  const paper = h('div', { class: 'newspaper' },
    h('div', { class: `masthead${ch.paper.length > 38 ? ' longer' : ch.paper.length > 28 ? ' long' : ''}` }, ch.paper),
    h('div', { class: 'dateline' }, h('span', null, ch.date), h('span', null, 'One Penny'), h('span', null, `No. ${1000 + ch.year % 100 * 7}`)),
    h('div', { class: 'headline' }, ch.headline),
    h('div', { class: 'columns' }, ch.briefing.map((p) => h('p', null, p))),
    h('div', { class: 'paper-box' },
      h('div', { class: 'paper-box-title' }, 'Your orders'),
      h('ul', null, ch.objectives.map((o) => h('li', null, o.text)), ch.deadline ? h('li', null, `By ${turnDate(ch.deadline + seasonsTo(ch.date))} (${ch.deadline} seasons)`) : null),
      h('div', { class: 'paper-box-title' }, 'New in this chapter'),
      h('ul', null, ch.newRules.map((r) => h('li', null, r))),
      rec && pr.retinue?.length ? h('div', { class: 'paper-box-title' }, `Marching with ${rec.hero.name}`) : null,
      rec && pr.retinue?.length ? h('ul', null, pr.retinue.map((v) => h('li', null, `${unitDef(v.def).name}${veteranRank(v.xp)}`))) : null),
  );
  // An Ironman fights one war at a time.
  const away = rec?.field ? `${rec.hero.name} is Ironman, and away in ${rec.field.what}: they cannot take the field here until that is decided (or given up, in the Hall of Heroes).` : null;
  const body = away ? h('div', { class: 'col', style: { gap: '10px' } }, h('div', { class: 'warn' }, away), paper) : paper;
  openModal(`${c.name} — ${ch.title}`, body, [
    {
      label: rec ? (away ? `${rec.hero.name} is away` : `Take the field with ${rec.hero.name}`) : 'Take the field',
      primary: !away,
      onClick: () => {
        if (away) return false;
        closeParent();
        hooks.newGame(chapterGame(c.id, ch, rec?.hero ?? null, rec ? pr.retinue ?? [] : []));
      },
    },
    { label: 'Back' },
  ], { width: '820px' });
}

function veteranRank(xp: number): string {
  return xp >= 60 ? ' (Elite)' : xp >= 30 ? ' (Veteran)' : xp >= 12 ? ' (Seasoned)' : '';
}

