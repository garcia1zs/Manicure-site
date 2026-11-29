// Site público: carrega dados do Supabase e monta as seções.
import { sb, configured } from './supabase.js';
import { $, $$, h, clear, brl, duration, safeUrl, waLink, CATEGORIES, stars, onlyDigits, WEEKDAYS, timeHM } from './util.js';
import { icon } from './icons.js';
import { initBooking, selectService } from './booking.js';

const S = {}; // settings públicas (chave -> valor)

// ---------- menu / header ----------
const header = $('#header'), nav = $('#nav'), menuBtn = $('#menu-btn');
menuBtn.append(icon('menu'));
menuBtn.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', open);
  menuBtn.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
});
$$('a', nav).forEach((a) => a.addEventListener('click', () => { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); }));
const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 10);
onScroll(); addEventListener('scroll', onScroll, { passive: true });
$('#year').textContent = new Date().getFullYear();

// revelar ao rolar (discreto; respeita reduced-motion via CSS)
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: 0.15 }) : null;
const observe = () => $$('.reveal:not(.in)').forEach((el) => io ? io.observe(el) : el.classList.add('in'));

// ---------- carregamento ----------
async function load() {
  if (!configured) {
    const msg = 'Configure js/supabase.js com a URL e a chave pública do seu projeto Supabase.';
    $('#services-list').replaceChildren(h('p', { class: 'empty' }, msg));
    $('#booking').replaceChildren(h('p', { class: 'empty' }, msg));
    renderStatic();
    return;
  }
  const [svc, gal, set, hrs, tes] = await Promise.all([
    sb.from('services').select('*').eq('is_active', true).order('display_order').order('created_at'),
    sb.from('gallery').select('*').eq('is_active', true).order('display_order'),
    sb.from('site_settings').select('setting_key,setting_value').eq('is_public', true),
    sb.from('business_hours').select('*').order('weekday'),
    sb.from('testimonials').select('*').order('display_order'),
  ]);
  (set.data || []).forEach((r) => { S[r.setting_key] = r.setting_value; });
  renderStatic();
  renderServices(svc.error ? null : svc.data);
  renderGallery(gal.error ? null : gal.data);
  renderHours(hrs.data || []);
  renderQuotes(tes.data || []);
  initBooking(svc.data || [], S);
  observe();
}

function renderStatic() {
  const wa = onlyDigits(S.whatsapp);
  const phone = S.phone_display, address = S.address;
  // hero
  const hi = $('#hero-image'); clear(hi);
  const heroUrl = safeUrl(S.hero_image_url);
  hi.append(heroUrl
    ? h('img', { class: 'arch__img', src: heroUrl, alt: 'Unhas feitas pela Nina Nails', fetchpriority: 'high' })
    : h('div', { class: 'arch__empty', 'aria-hidden': 'true' }, 'Nina Nails'));
  const trust = clear($('#hero-trust'));
  if (S.google_rating) trust.append(h('span', {}, stars(5), ' ', h('b', {}, `${S.google_rating} no Google`)));
  if (S.google_reviews_count) trust.append(h('span', {}, `${S.google_reviews_count} avaliações`));
  if (address) trust.append(h('span', {}, 'Rio Grande da Serra - SP'));
  // sobre
  const ai = clear($('#about-image')); const aUrl = safeUrl(S.about_image_url);
  if (aUrl) ai.append(h('img', { class: 'about__img', src: aUrl, alt: 'Nina, manicure', loading: 'lazy' }));
  else ai.hidden = true;
  $('#about-text').textContent = S.about_text || '';
  // avaliações
  const rt = clear($('#rating'));
  if (S.google_rating) {
    rt.append(h('div', { class: 'rating__num' }, S.google_rating), h('div', {}, stars(5), h('p', {}, `${S.google_reviews_count || ''} avaliações no Google`)));
    const gUrl = safeUrl(S.google_reviews_url);
    if (gUrl) rt.append(h('a', { class: 'btn btn--ghost', href: gUrl, target: '_blank', rel: 'noopener' }, 'Ver avaliações no Google'));
  }
  // contato
  const list = clear($('#contact-list'));
  if (address) list.append(h('div', {}, icon('pin'), h('div', {}, address,
    h('small', {}, h('a', { href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`, target: '_blank', rel: 'noopener' }, 'Como chegar')))));
  if (wa) list.append(h('div', {}, icon('whatsapp'), h('div', {}, h('a', { href: waLink(wa), target: '_blank', rel: 'noopener' }, phone || 'WhatsApp'), h('small', {}, 'Atendimento pelo WhatsApp'))));
  const ig = String(S.instagram || '').replace(/^@/, '').trim();
  if (/^[A-Za-z0-9._]{1,30}$/.test(ig)) list.append(h('div', {}, icon('instagram'), h('a', { href: `https://instagram.com/${ig}`, target: '_blank', rel: 'noopener' }, `@${ig}`)));
  if (address) $('#map').src = `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`;
  // rodapé
  const fc = clear($('#footer-contact')); fc.append(h('h4', {}, 'Contato'));
  const ul = h('ul'); if (address) ul.append(h('li', {}, address)); if (phone) ul.append(h('li', {}, phone));
  if (/^[A-Za-z0-9._]{1,30}$/.test(ig)) ul.append(h('li', {}, h('a', { href: `https://instagram.com/${ig}`, target: '_blank', rel: 'noopener' }, `Instagram @${ig}`)));
  fc.append(ul);
  // WhatsApp flutuante
  const fl = $('#wa-float');
  if (wa) { fl.href = waLink(wa, 'Olá, Nina! Vim pelo seu site.'); clear(fl).append(icon('whatsapp')); fl.hidden = false; }
}

function renderHours(rows) {
  const open = rows.filter((r) => r.is_open);
  const box = h('div', {}, icon('clock'));
  const body = h('div', {}, 'Horário de funcionamento');
  if (!open.length) body.append(h('small', {}, 'Consulte os horários pelo WhatsApp.'));
  else {
    const ul = h('ul', { class: 'hours' });
    open.forEach((r) => ul.append(h('li', {}, h('span', {}, WEEKDAYS[r.weekday]), h('span', {}, `${timeHM(r.opening_time)} – ${timeHM(r.closing_time)}`))));
    body.append(ul);
  }
  box.append(body); $('#contact-list').append(box);
}

function renderServices(list) {
  const root = clear($('#services-list'));
  if (list === null) return root.append(h('p', { class: 'empty' }, 'Não foi possível carregar os serviços agora. Tente novamente em instantes.'));
  if (!list.length) return root.append(h('p', { class: 'empty' }, 'Os serviços serão exibidos aqui em breve.'));
  list.forEach((s) => {
    const url = safeUrl(s.image_url);
    const price = brl(s.price), dur = duration(s.duration_minutes);
    root.append(h('article', { class: 'card reveal' },
      url && h('img', { class: 'card__img', src: url, alt: s.name, loading: 'lazy' }),
      h('div', { class: 'card__body' },
        h('h3', {}, s.name),
        s.description && h('p', { class: 'card__desc' }, s.description),
        (price || dur) && h('div', { class: 'card__meta' }, price && h('span', { class: 'price' }, price), dur && h('span', {}, dur)),
        h('a', { class: 'btn btn--ghost btn--sm', href: '#agendamento', onclick: () => selectService(s.id) }, 'Agendar'))));
  });
}

// ---------- galeria + lightbox ----------
let galleryItems = [], current = [], lbIndex = 0;
function renderGallery(list) {
  const grid = clear($('#gallery-grid')), filters = clear($('#gallery-filters'));
  if (list === null) return grid.append(h('p', { class: 'empty' }, 'Não foi possível carregar a galeria agora.'));
  galleryItems = list;
  if (!list.length) return grid.append(h('p', { class: 'empty', style: 'grid-column:1/-1' }, 'Em breve, fotos dos trabalhos da Nina estarão aqui.'));
  const cats = ['todos', ...Object.keys(CATEGORIES).filter((c) => list.some((i) => i.category === c))];
  const draw = (cat) => {
    current = cat === 'todos' ? list : list.filter((i) => i.category === cat);
    clear(grid);
    current.forEach((it, idx) => grid.append(h('button', { class: 'gallery__item', 'aria-label': `Ampliar: ${it.title || CATEGORIES[it.category]}`, onclick: () => openLb(idx) },
      h('img', { src: safeUrl(it.image_url), alt: it.title || `Trabalho de ${CATEGORIES[it.category]}`, loading: 'lazy' }))));
    $$('.chip', filters).forEach((c) => c.setAttribute('aria-pressed', c.dataset.cat === cat));
  };
  if (cats.length > 2) cats.forEach((c) => filters.append(h('button', { class: 'chip', 'data-cat': c, 'aria-pressed': 'false', onclick: () => draw(c) }, c === 'todos' ? 'Todos' : CATEGORIES[c])));
  draw('todos');
}
const lb = $('#lightbox'), lbImg = $('img', lb), lbCap = $('.lightbox__cap', lb);
$('.lightbox__close', lb).append(icon('x')); $('.lightbox__prev', lb).append(icon('left')); $('.lightbox__next', lb).append(icon('right'));
let lastFocus = null;
function showLb() { const it = current[lbIndex]; lbImg.src = safeUrl(it.image_url); lbImg.alt = it.title || ''; lbCap.textContent = it.title || CATEGORIES[it.category]; }
function openLb(i) { lastFocus = document.activeElement; lbIndex = i; showLb(); lb.classList.add('open'); document.body.style.overflow = 'hidden'; $('.lightbox__close', lb).focus(); }
function closeLb() { lb.classList.remove('open'); document.body.style.overflow = ''; lastFocus && lastFocus.focus(); }
const step = (d) => { lbIndex = (lbIndex + d + current.length) % current.length; showLb(); };
$('.lightbox__close', lb).onclick = closeLb; $('.lightbox__prev', lb).onclick = () => step(-1); $('.lightbox__next', lb).onclick = () => step(1);
lb.addEventListener('click', (e) => { if (e.target === lb) closeLb(); });
addEventListener('keydown', (e) => {
  if (!lb.classList.contains('open')) return;
  if (e.key === 'Escape') closeLb(); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1);
});

function renderQuotes(list) {
  const root = clear($('#quotes'));
  list.filter((t) => t.is_active && t.is_authorized).forEach((t) =>
    root.append(h('blockquote', { class: 'quote reveal', style: 'margin:0' }, h('p', {}, t.content), h('footer', {}, t.author_name))));
}

load().catch(() => {
  $('#services-list').replaceChildren(h('p', { class: 'empty' }, 'Não foi possível carregar o conteúdo. Recarregue a página.'));
});
