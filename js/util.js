// Utilitários compartilhados (site público e painel).
import { icon } from './icons.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Cria elementos de forma segura (sempre textContent; nunca innerHTML com dados). */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) return c.forEach(add);
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return el;
}
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

export const brl = (n) => (n === null || n === undefined || n === '') ? null
  : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const duration = (m) => {
  if (!m) return null;
  const hh = Math.floor(m / 60), mm = m % 60;
  return hh ? (mm ? `${hh}h${String(mm).padStart(2, '0')}` : `${hh}h`) : `${mm} min`;
};
export const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const todayISO = () => { const d = new Date(); return isoDate(d.getFullYear(), d.getMonth(), d.getDate()); };
export const dateBR = (iso) => iso ? iso.split('-').reverse().join('/') : '';
export const timeHM = (t) => (t || '').slice(0, 5);
export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const CATEGORIES = {
  alongamento: 'Alongamento', esmaltacao: 'Esmaltação', 'nail-art': 'Nail Art',
  decoracoes: 'Decorações', outros: 'Outros',
};

/** Aceita só http(s) para URLs vindas do banco. */
export function safeUrl(u) {
  try { const x = new URL(u); return ['http:', 'https:'].includes(x.protocol) ? x.href : null; } catch { return null; }
}
export const onlyDigits = (s) => String(s || '').replace(/\D/g, '');
export function maskPhone(v) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
export const waLink = (number, text) =>
  `https://wa.me/${onlyDigits(number)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

export function toast(msg, type = 'ok') {
  const t = h('div', { class: 'toast', role: 'status', style: type === 'err' ? 'background:#8a2c3a' : '' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 4200);
}

const ERRORS = {
  INVALID_NAME: 'Informe seu nome completo.',
  INVALID_PHONE: 'Informe um telefone válido com DDD.',
  SERVICE_UNAVAILABLE: 'Este serviço não está disponível para agendamento online no momento.',
  TOO_MANY_PENDING: 'Você já tem solicitações pendentes. Aguarde a confirmação da Nina.',
  SLOT_UNAVAILABLE: 'Esse horário acabou de ficar indisponível. Escolha outro, por favor.',
  FORBIDDEN: 'Você não tem permissão para esta ação.',
  INVALID_TRANSITION: 'Essa mudança de status não é permitida.',
  NOT_FOUND: 'Registro não encontrado.',
};
export function errMsg(err) {
  const raw = (err && err.message) || '';
  for (const k of Object.keys(ERRORS)) if (raw.includes(k)) return ERRORS[k];
  if (err && err.code === '23503') return 'Existe histórico vinculado a este item. Desative-o em vez de excluir.';
  return 'Algo deu errado. Verifique sua conexão e tente novamente.';
}

/** Redimensiona e converte para WebP antes do upload (melhor desempenho). */
export async function optimizeImage(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.86));
    return blob && blob.type === 'image/webp' ? blob : file;
  } catch { return file; }
}
export const ALLOWED_IMAGES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BYTES = 5 * 1024 * 1024;
export function validateImage(file) {
  if (!ALLOWED_IMAGES.includes(file.type)) return 'Use imagens JPG, PNG ou WebP.';
  if (file.size > 15 * 1024 * 1024) return 'Imagem muito grande (máx. 15 MB antes da otimização).';
  return null;
}

export function stars(n = 5) {
  const s = h('span', { class: 'stars', role: 'img', 'aria-label': `${n} de 5 estrelas` });
  for (let i = 0; i < n; i++) s.append(icon('star'));
  return s;
}
