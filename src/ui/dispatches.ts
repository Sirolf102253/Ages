/** The paper's dispatch, printed as the late edition, with the Luminary's answers. */
import type { Controller } from '../game/controller';
import { dispatchView } from '../core/dispatches';
import { gameDate } from '../core/calendar';
import { h } from './dom';
import { openModal, type ModalHandle } from './modals';
import { audio } from '../audio/audio';

export function dispatchModal(c: Controller): void {
  const v = dispatchView(c.state, c.human);
  if (!v || document.querySelector('.newspaper.dispatch')) return;
  let m: ModalHandle | null = null;
  const answers = h('div', { class: 'dispatch-answers' });
  v.choices.forEach((ch, i) => {
    const row = h('button', {
      class: `dispatch-answer ${ch.problem ? 'off' : ''}`,
      disabled: !!ch.problem,
      onclick: () => {
        if (c.answerDispatch(i)) {
          audio.chime?.();
          m?.close();
        }
      },
    },
    h('b', null, ch.label),
    h('span', { class: 'fx' }, ch.problem ? `${ch.effects} — ${ch.problem}` : ch.effects));
    answers.appendChild(row);
  });
  const paper = h('div', { class: 'newspaper dispatch' },
    h('div', { class: `masthead${v.paper.length > 38 ? ' longer' : v.paper.length > 28 ? ' long' : ''}` }, v.paper),
    h('div', { class: 'dateline' }, h('span', null, gameDate(c.state, c.state.turn)), h('span', null, 'Late Edition'), h('span', null, 'One Penny')),
    h('div', { class: 'headline' }, v.headline),
    h('div', { class: `columns ${v.text.join(' ').length < 420 ? 'single' : ''}` }, v.text.map((p) => h('p', null, p))),
    h('div', { class: 'paper-box' },
      h('div', { class: 'paper-box-title' }, 'Your answer'),
      answers,
      h('div', { class: 'muted-paper' }, 'Left unanswered until next season, the paper takes the last of these.')),
  );
  m = openModal('A Dispatch', paper, [{ label: 'Decide later' }], { width: '700px' });
}
