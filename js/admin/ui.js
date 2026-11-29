// Componentes de interface do painel.
import { h, $ } from '../util.js';

export function modal(title, body) {
  const dlg = h('dialog', {}, h('h3', {}, title), body);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
  return dlg;
}
export function confirmBox(text, okLabel = 'Confirmar', danger = true) {
  return new Promise((resolve) => {
    const dlg = modal('Confirmação', h('div', {},
      h('p', {}, text),
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn--ghost btn--sm', onclick: () => { resolve(false); dlg.close(); } }, 'Voltar'),
        h('button', { class: `btn btn--sm ${danger ? 'btn--danger' : 'btn--primary'}`, onclick: () => { resolve(true); dlg.close(); } }, okLabel))));
    dlg.addEventListener('close', () => resolve(false));
  });
}
export const field = (label, input, hint) => {
  const id = 'f' + Math.random().toString(36).slice(2, 8); input.id = id;
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint && h('p', { class: 'hint' }, hint));
};
export const title = (t) => h('h1', { class: 'page-title' }, t);
export function notice(el, text, ok = true) {
  el.className = ok ? 'msg-ok' : 'msg-err'; el.textContent = text; el.setAttribute('role', 'status');
}
export const closeDlg = (el) => el.closest('dialog')?.close();
