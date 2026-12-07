// Plataforma de Aulas — interface (aluno, área de membros e painel admin)
{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
const CFG = window.APP_CONFIG || {};
const S = { user: null, settings: {}, view: 'home', p: {}, progress: new Set() };
let wmTimer = null, askResolve = null;

// ---------------------------------------------------------------- utilidades
const PAL = [['#ff6b3d', '#ffc93c'], ['#7c5cff', '#29d3c2'], ['#ff4f8b', '#ffb86b'], ['#2ec5ff', '#6a5cff'], ['#1fb980', '#c8e64a'], ['#ff8a3d', '#ff3d71']];
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
function mix(h1, h2, t) { // mistura duas cores hex
  const p = h => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(h || '') || [0, '07', '17', '39']; return [1, 2, 3].map(i => parseInt(m[i], 16)); };
  const x = p(h1), y = p(h2);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function poster(title, seed) {
  const P = S.settings.primary_color || '#071739', A = S.settings.accent_color || '#f5a858', h = hash(seed || title);
  const pals = [[P, mix(P, '#2f55b8', .5)], [mix(P, '#000', .25), mix(P, '#4c74d6', .35)], [mix(P, '#0b2a6b', .7), mix(P, '#000', .35)], [mix(P, '#1c2f6e', .6), P]];
  const [a, b] = pals[h % pals.length];
  const cx = 250 + (h % 7) * 20, cy = 80 + (h % 5) * 24;
  const lines = []; let cur = '';
  for (const w of String(title || 'Curso').split(/\s+/)) { if ((cur + ' ' + w).trim().length > 13 && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur);
  const L = lines.slice(0, 5), y0 = 520 - L.length * 50;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="560" fill="url(#g)"/><circle cx="${cx}" cy="${cy}" r="120" fill="none" stroke="${A}" stroke-width="2" stroke-dasharray="2 9" opacity=".9"/><circle cx="${cx}" cy="${cy}" r="86" fill="none" stroke="${A}" stroke-width="3" opacity=".95"/><circle cx="${cx + 61}" cy="${cy + 61}" r="7" fill="${A}"/><circle cx="40" cy="300" r="110" fill="#fff" opacity=".05"/><rect x="32" y="${y0 - 64}" width="44" height="5" rx="2.5" fill="${A}"/><text font-family="Montserrat, Arial, sans-serif" font-weight="800" font-size="42" fill="#fff">${L.map((l, i) => `<tspan x="32" y="${y0 + i * 50}">${esc(l)}</tspan>`).join('')}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
const cover = c => c.cover_url || poster(c.title, c.id);
const fmtSize = b => !b ? '' : b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const fmtDate = d => d ? new Date(d).toLocaleDateString('pt-BR') : '';
const ext = name => (String(name).split('.').pop() || 'arq').slice(0, 4).toLowerCase();
const EXT_COLOR = { pdf: '#ff4d6a', doc: '#3d7bff', docx: '#3d7bff', xls: '#1fb980', xlsx: '#1fb980', csv: '#1fb980', ppt: '#ff8a3d', pptx: '#ff8a3d', zip: '#8a6cff', mp3: '#29b6d3', png: '#d34fd3', jpg: '#d34fd3', jpeg: '#d34fd3' };
const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const initials = u => (first(u.full_name) || u.email || '?').slice(0, 1).toUpperCase();
const pct = (ids, set) => ids.length ? Math.round(ids.filter(i => set.has(i)).length / ids.length * 100) : 0;
const genCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const isAdmin = () => S.user?.role === 'admin';

function toast(msg, err) {
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), err ? 6000 : 3200);
}
const fail = e => { console.error(e); toast(e.message || String(e), true); };

function modal(title, body, wide) {
  closeModal();
  const m = document.createElement('div'); m.className = 'modal-wrap';
  m.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-h"><h3>${esc(title)}</h3><button class="icon-btn" data-a="closeModal" aria-label="Fechar">×</button></div><div class="modal-b">${body}</div></div>`;
  m.addEventListener('mousedown', e => { if (e.target === m) closeModal(); });
  document.body.append(m);
  const f = m.querySelector('input:not([type=hidden]),textarea'); f && f.focus();
  return m;
}
function closeModal() { $$('.modal-wrap').forEach(x => x.remove()); if (askResolve) { askResolve(false); askResolve = null; } }
function ask(text, yes = 'Sim, excluir') {
  return new Promise(res => {
    modal('Confirmar', `<p>${esc(text)}</p><div class="modal-f"><button class="btn ghost" data-a="closeModal">Cancelar</button><button class="btn danger" data-a="askYes">${esc(yes)}</button></div>`);
    askResolve = res;
  });
}
function confetti() {
  const cols = [S.settings.primary_color, S.settings.accent_color, '#fff', '#2fc47d', '#7c5cff'];
  for (let i = 0; i < 60; i++) {
    const c = document.createElement('i'); c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw'; c.style.background = cols[i % cols.length];
    c.style.animationDelay = Math.random() * .6 + 's'; c.style.transform = `rotate(${Math.random() * 360}deg)`;
    document.body.append(c); setTimeout(() => c.remove(), 3200);
  }
}

// ---------------------------------------------------------------- marca
function applyBrand() {
  const s = S.settings, r = document.documentElement;
  r.style.setProperty('--primary', s.primary_color || '#071739');
  r.style.setProperty('--accent', s.accent_color || '#f5a858');
  r.style.setProperty('--on-accent', lum(s.accent_color || '#f5a858') > .62 ? '#111827' : '#fff');
  r.style.setProperty('--bg', s.bg_color || '#ffffff');
  r.dataset.tone = lum(s.bg_color || '#ffffff') > .5 ? 'light' : 'dark';
  r.style.setProperty('--on-primary', lum(s.primary_color || '#071739') > .72 ? '#111827' : '#fff');
  document.title = s.platform_name || 'Plataforma de Aulas';
  $('#favicon').href = s.favicon_url || s.logo_url || poster((s.platform_name || 'A').slice(0, 1), s.platform_name);
}
function lum(hex) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || ''); if (!m) return 0;
  return (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255;
}
const brandHTML = () => `<button class="brand" data-a="go" data-v="home" aria-label="${esc(S.settings.platform_name || 'Início')}">${S.settings.logo_url ? `<img src="${esc(S.settings.logo_url)}" alt="${esc(S.settings.platform_name || '')}">${S.settings.logo_tagline ? `<span class="tagline">${esc(S.settings.logo_tagline)}</span>` : ''}` : `<span class="mono">${esc((S.settings.platform_name || 'A').slice(0, 1))}</span><span>${esc(S.settings.platform_name || 'Minha Escola')}</span>`}</button>`;

// ---------------------------------------------------------------- ícones
const IC = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  tv: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M10 8.5l4.5 2.5-4.5 2.5z"/><path d="M8 21h8"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  user: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.5a6 6 0 0 1 11 0"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', chev: '<path d="M6 9l6 6 6-6"/>',
  clip: '<path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
const ico = (n, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

// ---------------------------------------------------------------- navegação
function go(view, p = {}) { S.view = view; S.p = p; render(); window.scrollTo(0, 0); }
async function render() {
  stopWm(); closeModal(); applyBrand();
  if (!S.user) { app.dataset.view = 'login'; app.innerHTML = loginView(); return; }
  app.dataset.view = S.view;
  const dock = [['home', 'Início', 'home'], ['courses', 'Cursos', 'tv'], ['members', 'Materiais', 'file'], ['account', 'Conta', 'user']].concat(isAdmin() ? [['admin', 'Painel', 'sliders']] : []);
  const on = S.view === 'lesson' ? 'courses' : S.view;
  app.innerHTML = `${api.mode === 'demo' ? `<div class="demo-band"><span>Demonstração: dados de exemplo, nada é salvo.</span><span class="demo-switch" role="group" aria-label="Ver a plataforma como"><b>Ver como:</b><button class="${isAdmin() ? '' : 'on'}" data-a="demoSwitch" data-e="aluno@demo.com" ${isAdmin() ? '' : 'aria-pressed="true"'}>Aluno</button><button class="${isAdmin() ? 'on' : ''}" data-a="demoSwitch" data-e="admin@demo.com" ${isAdmin() ? 'aria-pressed="true"' : ''}>Administrador</button></span></div>` : ''}
  <header class="top"><div class="wrap">${brandHTML()}<span class="spacer"></span>
    <button class="icon-btn" data-a="search" aria-label="Buscar aulas">${ico('search', 19)}</button>
    <button class="avatar" data-a="go" data-v="account" aria-label="Minha conta">${esc(initials(S.user))}</button></div></header>
  <main class="wrap" id="view"><div class="loading">Carregando…</div></main>
  <footer class="foot"><div class="wrap row"><span>© ${new Date().getFullYear()} ${esc(S.settings.platform_name || '')} · Todos os direitos reservados</span><span class="spacer"></span>${S.settings.support_contact ? `<span>Suporte: ${esc(S.settings.support_contact)}</span>` : ''}</div></footer>
  <nav class="dock" aria-label="Menu principal">${dock.map(([v, l, i]) => `<button class="${on === v ? 'on' : ''}" data-a="go" data-v="${v}" data-dock="${v}" ${on === v ? 'aria-current="page"' : ''}>${ico(i)}<span>${l}</span></button>`).join('')}</nav>`;
  refreshBadges();
  const band = $('.demo-band');
  document.documentElement.style.setProperty('--band-h', band ? band.offsetHeight + 'px' : '0px');
  const v = $('#view');
  try { await VIEWS[S.view](v, S.p); } catch (e) { console.error(e); v.innerHTML = `<div class="empty" style="margin-top:32px"><h2>Ops!</h2><p>${esc(e.message)}</p><button class="btn primary" data-a="go" data-v="home">Voltar ao início</button></div>`; }
}

// avisos: dúvidas novas (admin) e respostas novas (aluno)
async function refreshBadges() {
  try {
    const [adm, mine] = await Promise.all([isAdmin() ? api.countNewQuestions() : 0, api.countMyNewAnswers()]);
    S.newQ = adm; S.newA = mine;
    const put = (v, n, label) => { const b = document.querySelector(`[data-dock="${v}"]`); if (!b) return; b.querySelector('.dot')?.remove(); if (n) b.insertAdjacentHTML('beforeend', `<span class="dot" aria-label="${n} ${label}">${n > 9 ? '9+' : n}</span>`); };
    put('admin', adm, 'dúvidas novas'); put('account', mine, 'respostas novas');
    const t = document.querySelector('[data-tab="inbox"] .count'); if (t) t.textContent = adm || '';
  } catch (_) {}
}

// ---------------------------------------------------------------- login
let loginTab = 'in';
function loginView() {
  const s = S.settings;
  const art = s.banner_url ? ` img" style="background-image:url('${esc(s.banner_url)}')` : '';
  const forms = {
    in: `<form data-f="login"><div class="field"><label for="le">E-mail</label><input id="le" name="email" type="email" required autocomplete="email"></div>
      <div class="field"><label for="lp">Senha</label><input id="lp" name="password" type="password" required autocomplete="current-password"></div>
      <button class="btn primary" style="width:100%">Entrar</button>
      <p class="small muted" style="margin-top:14px"><a href="#" data-a="loginTab" data-t="reset">Esqueci minha senha</a></p></form>`,
    first: `<form data-f="first"><p class="muted small" style="margin-top:0">Recebeu da HorseUp um <b>código de primeiro acesso</b>? Use-o aqui para criar a sua senha.</p>
      <div class="field"><label for="fe">E-mail</label><input id="fe" name="email" type="email" required autocomplete="email"></div>
      <div class="field"><label for="fc">Código de primeiro acesso</label><input id="fc" name="code" type="text" required autocomplete="one-time-code" placeholder="Ex.: K7Q2M9XA" style="text-transform:uppercase;letter-spacing:.08em"></div>
      <div class="field"><label for="fp">Crie sua senha (mín. 8 caracteres)</label><input id="fp" name="password" type="password" minlength="8" required autocomplete="new-password"></div>
      <div class="field"><label for="fp2">Repita a senha</label><input id="fp2" name="password2" type="password" minlength="8" required autocomplete="new-password"></div>
      <button class="btn primary" style="width:100%">Criar senha e entrar</button></form>`,
    reset: `<form data-f="reset"><p class="muted">Informe seu e-mail. Enviaremos um link para você criar uma nova senha.</p>
      <div class="field"><label for="re">E-mail</label><input id="re" name="email" type="email" required autocomplete="email"></div>
      <button class="btn primary" style="width:100%">Enviar link</button>
      <p class="small muted" style="margin-top:16px">Recebeu um <b>código de acesso</b> da HorseUp? <a href="#" data-a="loginTab" data-t="first">Use o código aqui</a>.</p>
      <p class="small" style="margin-top:8px"><a href="#" data-a="loginTab" data-t="in">Voltar para entrar</a></p></form>`,
  };
  return `<div class="login">
    <section class="login-art${art}">
      <span class="blob" style="width:380px;height:380px;right:-120px;top:-120px;border:3px solid var(--accent);opacity:.8"></span><span class="blob" style="width:300px;height:300px;right:-80px;top:-80px;border:1px dashed var(--accent);opacity:.6"></span>
      ${brandHTML()}
      <div class="mini-posters"><img src="${poster('Aulas em vídeo', 'a')}" alt=""><img src="${poster('Materiais da turma', 'b')}" alt=""><img src="${poster('Seu progresso', 'c')}" alt=""></div>
      <div><h1>${esc(s.welcome_title || 'Bem-vindo(a)!')}</h1><p style="font-size:18px;max-width:520px">${esc(s.welcome_text || '')}</p></div>
    </section>
    <section class="login-form"><div class="box">
      ${loginTab !== 'reset' ? `<div class="tabs"><button class="${loginTab === 'in' ? 'on' : ''}" data-a="loginTab" data-t="in">Entrar</button><button class="${loginTab === 'first' ? 'on' : ''}" data-a="loginTab" data-t="first">Primeiro acesso</button></div>` : '<h2>Esqueci minha senha</h2>'}
      ${forms[loginTab]}
      ${api.mode === 'demo' ? `<div class="demo-box"><b>Modo demonstração</b><p style="margin:6px 0 10px">Experimente os dois lados da plataforma:</p><div class="row"><button class="btn primary sm" data-a="demoLogin" data-e="admin@demo.com">Entrar como Admin</button><button class="btn accent sm" data-a="demoLogin" data-e="aluno@demo.com">Entrar como Aluno</button></div></div>` : ''}
      ${s.support_contact ? `<p class="small muted" style="margin-top:20px">Precisa de ajuda? ${esc(s.support_contact)}</p>` : ''}
    </div></section></div>`;
}
async function afterLogin(u) {
  S.user = u;
  let code = null; try { code = localStorage.getItem('pendingCode'); } catch (_) {}
  if (code) { try { const n = await api.joinClass(code); toast('Você entrou na turma ' + n + '!'); } catch (e) { fail(e); } try { localStorage.removeItem('pendingCode'); } catch (_) {} }
  go('home');
}

// ---------------------------------------------------------------- peças reutilizáveis
const LEVELS = [[0, 'Primeiros passos'], [5, 'Em ritmo'], [15, 'Dedicado(a)'], [30, 'Expert'], [60, 'Lenda']];
const VIEWS = {};
// onde o aluno parou (ou a próxima aula ainda não concluída)
function where(t, lessonId, prog) {
  const flat = t.modules.flatMap((m, mi) => m.lessons.map((l, li) => ({ m, mi, l, li })));
  let x = lessonId && flat.find(f => f.l.id === lessonId);
  if (x && prog.has(x.l.id)) { const k = flat.indexOf(x); x = flat.slice(k + 1).find(f => !prog.has(f.l.id)) || x; }
  return x || flat.find(f => !prog.has(f.l.id)) || flat[0] || null;
}
const attr = o => Object.entries(o).map(([k, v]) => `${k}="${esc(v)}"`).join(' ');
const tile = (img, caption, p, a, opt = {}) => `<button class="tile" ${attr(a)}><span class="tile-img"><img src="${esc(img)}" alt="" loading="lazy">
  ${opt.tag ? `<span class="tile-tag">${esc(opt.tag)}</span>` : ''}${p === 100 ? `<span class="tile-done">${ico('check', 14)}</span>` : ''}
  ${p != null ? `<span class="tile-bar"><i style="width:${p}%"></i></span>` : ''}</span><span class="tile-cap">${esc(caption)}</span>${opt.sub ? `<span class="tile-sub">${esc(opt.sub)}</span>` : ''}</button>`;
let railN = 0;
const rail = (title, items) => { const id = 'r' + (++railN); return `<section class="shelf"><div class="shelf-h"><h2>${esc(title)}</h2><span class="spacer"></span>
  <button class="icon-btn" data-a="rail" data-r="${id}" data-d="-1" aria-label="Anterior">${ico('back', 18)}</button><button class="icon-btn" data-a="rail" data-r="${id}" data-d="1" aria-label="Próximo">${ico('next', 18)}</button></div>
  <div class="rail" id="${id}">${items.join('')}</div></section>`; };
const joinForm = () => `<form class="join" data-f="join"><input name="code" type="text" placeholder="Código da turma" required aria-label="Código da turma"><button class="btn primary">Liberar acesso</button></form>`;
const noCourses = () => `<div class="empty"><div class="big">${ico('tv')}</div><h2>Nenhum curso liberado ainda</h2><p class="muted">Seus cursos aparecem aqui assim que a HorseUp liberar a sua turma.${S.settings.support_contact ? ' Dúvidas: ' + esc(S.settings.support_contact) : ''}</p></div>`;

// ---------------------------------------------------------------- INÍCIO
VIEWS.home = async (v) => {
  const [courses, prog, last] = await Promise.all([api.listCourses(), api.myProgress(), api.lastWatched()]);
  S.progress = prog;
  if (!courses.length) { v.innerHTML = `<div class="page-h"><span class="muted small">Olá, ${esc(first(S.user.full_name) || 'aluno(a)')}</span><h1>Que bom ter você aqui!</h1></div>${noCourses()}`; return; }
  const trees = await Promise.all(courses.map(c => api.getCourseTree(c.id)));
  const T = Object.fromEntries(trees.map(t => [t.id, t]));
  const lastBy = Object.fromEntries(last.map(x => [x.course_id, x]));
  const feat = courses.find(c => c.id === last.find(x => T[x.course_id])?.course_id) || courses.find(c => pct(c.lessonIds, prog) < 100) || courses[0];
  const pos = where(T[feat.id], lastBy[feat.id]?.lesson_id, prog), fp = pct(feat.lessonIds, prog);
  const img = S.settings.banner_url || feat.cover_url;
  const done = prog.size, li = LEVELS.findLastIndex(l => done >= l[0]), nx = LEVELS[li + 1];
  const lvlPct = nx ? Math.round((done - LEVELS[li][0]) / (nx[0] - LEVELS[li][0]) * 100) : 100;
  const going = last.filter(x => T[x.course_id]).map(x => ({ t: T[x.course_id], c: courses.find(c => c.id === x.course_id), w: where(T[x.course_id], x.lesson_id, prog) })).filter(x => x.w);
  const modItems = t => t.modules.filter(m => m.lessons.length).map(m => {
    const ids = m.lessons.map(l => l.id), nextL = m.lessons.find(l => !prog.has(l.id)) || m.lessons[0];
    return tile(cover(t), m.title, pct(ids, prog), { 'data-a': 'go', 'data-v': 'lesson', 'data-id': t.id, 'data-l': nextL.id }, { sub: m.lessons.length + (m.lessons.length > 1 ? ' aulas' : ' aula') });
  });
  const newA = await api.countMyNewAnswers().catch(() => 0);
  v.innerHTML = `
    <section class="feature ${img ? 'has-img' : ''}" ${img ? `style="--img:url('${esc(img)}')"` : ''}><div class="wrap"><div class="feature-in">
      <span class="eyebrow">Curso em destaque</span><h1>${esc(feat.title)}</h1>
      ${feat.description ? `<p class="muted clamp2">${esc(feat.description)}</p>` : ''}
      ${pos ? `<p style="margin:0">${lastBy[feat.id] ? 'Você parou em' : 'Comece por'} <b>Módulo ${pos.mi + 1} · Aula ${pos.li + 1}</b></p>` : ''}
      <div class="prow"><span class="pbar"><i style="width:${fp}%"></i></span><span>${fp}%</span></div>
      ${pos ? `<button class="btn primary lg" data-a="go" data-v="lesson" data-id="${esc(feat.id)}" data-l="${esc(pos.l.id)}">${ico('play', 16)} ${lastBy[feat.id] || fp ? 'Continuar aula' : 'Começar curso'}</button>` : ''}
    </div></div></section>
    ${newA ? `<button class="notice" data-a="go" data-v="account" data-h="duvidas">${ico('chat', 20)}<span><b>A equipe respondeu ${newA > 1 ? newA + ' dúvidas suas' : 'sua dúvida'}!</b> Toque para ler.</span>${ico('next', 18)}</button>` : ''}
    <div class="xp"><span>Seu nível: <span class="lvl">${esc(LEVELS[li][1])}</span></span><span class="muted">${done} aula${done === 1 ? '' : 's'} concluída${done === 1 ? '' : 's'}</span><span class="pbar"><i style="width:${lvlPct}%"></i></span><span class="muted">${nx ? `faltam ${nx[0] - done} para ${esc(nx[1])}` : 'nível máximo!'}</span></div>
    ${going.length ? rail('Continuar assistindo', going.map(x => tile(cover(x.c), x.w.m.title, pct(x.c.lessonIds, prog), { 'data-a': 'go', 'data-v': 'lesson', 'data-id': x.c.id, 'data-l': x.w.l.id }, { sub: x.c.title }))) : ''}
    ${trees.map(t => { const items = modItems(t); return items.length ? rail(t.title, items) : ''; }).join('')}`;
};

// ---------------------------------------------------------------- MEUS CURSOS
VIEWS.courses = async (v) => {
  const [courses, prog, classes] = await Promise.all([api.listCourses(), api.myProgress(), api.myClasses()]);
  S.progress = prog;
  const groups = isAdmin() ? [{ name: 'Todos os cursos', list: courses }] : classes.map(c => ({ name: c.name, list: courses.filter(k => c.courseIds.includes(k.id)) })).filter(g => g.list.length);
  v.innerHTML = `<div class="page-h"><span class="muted small">Olá, ${esc(first(S.user.full_name) || 'aluno(a)')}</span><h1>Meus cursos</h1></div>
    ${groups.length ? groups.map(g => `<section class="shelf"><div class="shelf-h"><h3>${esc(g.name)}</h3></div><div class="grid-tiles">${g.list.map(c => tile(cover(c), c.title, pct(c.lessonIds, prog), { 'data-a': 'openCourse', 'data-id': c.id }, { tag: c.published ? '' : 'Rascunho', sub: c.lessonIds.length + ' aulas' })).join('')}</div></section>`).join('') : noCourses()}
`;
};

// ---------------------------------------------------------------- AULA
function embedSrc(u) {
  u = String(u || '').trim();
  let m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,})/);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&modestbranding=1`;
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return /^https:\/\//.test(u) ? u : '';
}
const autoplayOn = () => { try { return localStorage.getItem('autoplay') !== '0'; } catch (_) { return true; } };
VIEWS.lesson = async (v, { id, l }) => {
  const [c, prog, qs] = await Promise.all([api.getCourseTree(id), api.myProgress(), api.listQuestions({ lesson_id: l, mine: true })]);
  S.progress = prog;
  const all = c.modules.flatMap(m => m.lessons), i = all.findIndex(x => x.id === l), les = all[i];
  if (!les) throw new Error('Aula não encontrada.');
  api.setLastWatched(c.id, les.id).catch(() => {});
  const mod = c.modules.find(m => m.lessons.includes(les));
  const prev = all[i - 1], next = all[i + 1], done = prog.has(les.id);
  let media = api.mode === 'demo' ? '<div class="noplay"><div><h3>Aqui aparece o vídeo da aula</h3><p class="small">Nesta demonstração os vídeos não estão carregados. Na plataforma real, o aluno assiste aqui, com a marca d\'água do e-mail dele por cima.</p></div></div>' : '<div class="noplay"><div><h3>Vídeo ainda não enviado</h3><p class="small">No painel admin, edite esta aula e faça o upload do vídeo.</p></div></div>';
  if (les.video_type === 'embed' && embedSrc(les.embed_url)) {
    media = `<iframe src="${esc(embedSrc(les.embed_url))}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${esc(les.title)}"></iframe>`;
  } else if (les.video_type !== 'embed' && les.video_path) {
    const url = await api.videoUrl(les, CFG.VIDEO_LINK_SECONDS || 14400);
    if (url) media = `<video src="${esc(url)}" controls playsinline preload="metadata" ${autoplayOn() ? 'autoplay' : ''} controlsList="nodownload noremoteplayback noplaybackrate" disablePictureInPicture disableRemotePlayback></video>`;
  }
  const lid = (x, cls = '') => `<button class="les ${cls}" data-a="go" data-v="lesson" data-id="${esc(c.id)}" data-l="${esc(x.id)}" data-q="${esc(x.title.toLowerCase())}"><span class="tick ${prog.has(x.id) ? 'done' : ''}">${ico('check', 12)}</span><span>${esc(x.title)}</span><span class="dur">${(x.lesson_files || []).length ? `<span title="Tem material complementar" aria-label="Tem material complementar">${ico('clip', 14)}</span> ` : ''}${x.duration_min ? x.duration_min + ' min' : ''}</span></button>`;
  v.innerHTML = `
    <div class="lesson-top"><button class="icon-btn" data-a="go" data-v="courses" aria-label="Voltar">${ico('back', 18)}</button>
      <div class="grow"><b>${esc(mod.title)}</b><div class="crumb"><button data-a="go" data-v="home">Início</button> › <button data-a="openCourse" data-id="${esc(c.id)}">${esc(c.title)}</button> › ${esc(les.title)}</div></div>
      <label class="switch"><span>Autoplay</span><input type="checkbox" data-a="autoplay" ${autoplayOn() ? 'checked' : ''} aria-label="Autoplay: passar para a próxima aula sozinho"></label></div>
    <div class="watch"><div>
      <div class="player" id="player">${media}${S.settings.watermark !== false ? `<div class="wm" id="wm">${esc(S.user.email)}</div>` : ''}</div>
      <div class="lesson-actions">
        ${prev ? `<button class="btn" data-a="go" data-v="lesson" data-id="${esc(c.id)}" data-l="${esc(prev.id)}">${ico('back', 16)} Anterior</button>` : ''}
        <button class="btn ${done ? 'is-done' : ''}" data-a="toggleDone" data-l="${esc(les.id)}" data-next="${esc(next?.id || '')}" data-id="${esc(c.id)}">${done ? ico('check', 18) + ' Concluída' : '<span class="ring"></span> Marcar como concluída'}</button>
        ${next ? `<button class="btn primary" data-a="go" data-v="lesson" data-id="${esc(c.id)}" data-l="${esc(next.id)}">Próxima aula ${ico('next', 16)}</button>` : ''}
      </div>
      <h2 class="lesson-title">${esc(les.title)}</h2>${les.description ? `<p class="desc">${esc(les.description)}</p>` : ''}
      ${(les.lesson_files || []).length ? `<section class="extras"><div class="tabline"><span>Material complementar</span></div><div class="extras-list">${les.lesson_files.map(x => `<button class="extra" data-a="openFile" data-b="lesson-files" data-path="${esc(x.file_path)}"><span class="ext sm" style="background:${EXT_COLOR[ext(x.file_name)] || 'var(--accent)'}">${esc(ext(x.file_name))}</span><span class="grow"><b>${esc(x.title)}</b><small class="muted">${esc(fmtSize(x.size_bytes))}</small></span><span class="dl">${ico('down', 18)}</span></button>`).join('')}</div></section>` : ''}
      <section class="ask"><div class="tabline"><span>Dúvidas e comentários</span></div>
        <form class="ask-form" data-f="ask"><input type="hidden" name="lesson" value="${esc(les.id)}">
          <label for="askb" class="ask-lock">${ico('chat', 18)} <span>Ficou com alguma dúvida ou dificuldade nesta aula? Escreva aqui. <b>Só a equipe ${esc(S.settings.platform_name || '')} vê</b> e a resposta aparece para você nesta mesma aula.</span></label>
          <textarea id="askb" name="body" required maxlength="4000" placeholder="Escreva sua dúvida, dificuldade ou comentário…"></textarea>
          <div class="row"><span class="spacer"></span><button class="btn primary">Enviar para a equipe</button></div></form>
        ${qs.length ? `<h4 class="muted small" style="margin:18px 0 4px">Suas mensagens nesta aula</h4>${qs.map(qCard).join('')}` : ''}
      </section></div>
    <aside class="mod-box"><div class="mod-head"><span>Módulos</span><span class="muted small">${pct(c.lessonIds, prog)}% concluído</span></div>
      <div class="search">${ico('search', 16)}<input type="search" placeholder="Buscar neste curso" data-filtermods aria-label="Buscar neste curso"></div>
      ${c.modules.map((m, k) => `<details class="mod" ${m === mod ? 'open' : ''} data-q="${esc(m.title.toLowerCase())}"><summary><span class="grow"><small>Módulo ${k + 1}</small><b>${esc(m.title)}</b></span>
        <span class="meta">${m.lessons.length} aula${m.lessons.length === 1 ? '' : 's'} · ${pct(m.lessons.map(x => x.id), prog)}%</span><span class="chev">${ico('chev', 16)}</span></summary>
        ${m.lessons.map(x => lid(x, x.id === les.id ? 'on' : '')).join('')}</details>`).join('')}
    </aside></div>`;
  startWm(); hookVideo(les, next, c.id);
  if (qs.some(q => !q.student_read)) api.markAnswersSeen().then(refreshBadges).catch(() => {});
};
const qCard = q => `<div class="qa"><div class="qa-q"><span class="avatar sm">${esc(initials(S.user))}</span><div class="grow"><b>Você</b> <span class="muted small">${esc(fmtDate(q.created_at))}</span>${q.lesson_title && !S.p.l ? ` <span class="muted small">· ${esc(q.lesson_title)}</span>` : ''}<p>${esc(q.body)}</p></div></div>
  ${q.answer ? `<div class="qa-a ${q.student_read ? '' : 'new'}"><span class="avatar sm brandav">${esc((S.settings.platform_name || 'E').slice(0, 1))}</span><div class="grow"><b>Equipe ${esc(S.settings.platform_name || '')}</b> <span class="muted small">${esc(fmtDate(q.answered_at))}</span>${q.student_read ? '' : ' <span class="badge ok">Nova resposta</span>'}<p>${esc(q.answer)}</p></div></div>` : '<div class="qa-wait"><span class="badge warn">Aguardando resposta</span></div>'}</div>`;
function hookVideo(les, next, courseId) {
  const vid = $('#player video'); if (!vid) return;
  const key = 'vt:' + les.id; let lastSave = 0;
  vid.addEventListener('loadedmetadata', () => { let t = 0; try { t = +localStorage.getItem(key) || 0; } catch (_) {} if (t > 5 && t < vid.duration - 10) vid.currentTime = t; });
  vid.addEventListener('timeupdate', () => { if (Math.abs(vid.currentTime - lastSave) > 5) { lastSave = vid.currentTime; try { localStorage.setItem(key, vid.currentTime); } catch (_) {} } });
  vid.addEventListener('ended', async () => {
    try { localStorage.removeItem(key); } catch (_) {}
    if (!S.progress.has(les.id)) { try { await api.setProgress(les.id, true); confetti(); } catch (e) { fail(e); } }
    go('lesson', { id: courseId, l: next && autoplayOn() ? next.id : les.id });
  });
}
function startWm() {
  const wm = $('#wm'), p = $('#player'); if (!wm || !p) return;
  const move = () => { wm.style.top = (8 + Math.random() * 78) + '%'; wm.style.left = (4 + Math.random() * 60) + '%'; };
  move(); wmTimer = setInterval(move, 7000);
}
function stopWm() { if (wmTimer) clearInterval(wmTimer); wmTimer = null; }

// ---------------------------------------------------------------- CONTA
VIEWS.account = async (v) => {
  const [classes, qs] = await Promise.all([api.myClasses(), api.listQuestions({ mine: true })]);
  const u = S.user;
  v.innerHTML = `<div class="page-h"><h1>Minha conta</h1></div><div class="acct">
    <div class="card"><div class="row"><span class="avatar xl">${esc(initials(u))}</span><div><h3 style="margin:0">${esc(u.full_name || 'Sem nome')}</h3><div class="muted small">${esc(u.email)}</div><span class="badge ${isAdmin() ? 'ok' : ''}">${isAdmin() ? 'Administrador(a)' : 'Aluno(a)'}</span></div></div>
      <form data-f="myname" style="margin-top:18px"><input name="name" type="text" value="${esc(u.full_name)}" placeholder="Seu nome completo" required aria-label="Seu nome"><button class="btn">Salvar nome</button></form></div>
    <div class="card"><h3>Minhas turmas</h3><div class="chips" style="margin-top:4px">${classes.map(c => `<span class="chip static">${esc(c.name)}</span>`).join('') || '<span class="muted small">Nenhuma turma ainda.</span>'}</div>
</div>
    <div class="card" id="duvidas"><h3>Minhas dúvidas</h3>${qs.length ? qs.map(q => `${qCard(q)}${q.lesson_id && q.course_id ? `<p class="small" style="margin:-4px 0 10px 44px"><a href="#" data-a="go" data-v="lesson" data-id="${esc(q.course_id)}" data-l="${esc(q.lesson_id)}">Abrir a aula ${esc(q.lesson_title)}</a></p>` : ''}`).join('') : '<p class="muted small">Você ainda não enviou dúvidas. Na tela de cada aula há um espaço para escrever para a equipe.</p>'}</div>
    <div class="card"><h3>Trocar senha</h3><form data-f="newpw"><input name="password" type="password" minlength="6" required placeholder="Nova senha (mín. 6 caracteres)" aria-label="Nova senha" autocomplete="new-password"><button class="btn">Atualizar senha</button></form></div>
    <div><button class="btn ghost" data-a="logout">Sair da conta</button></div></div>`;
  if (S.p.h === 'duvidas') $('#duvidas')?.scrollIntoView({ block: 'start' });
  if (qs.some(q => !q.student_read)) api.markAnswersSeen().then(refreshBadges).catch(() => {});
};

// ---------------------------------------------------------------- ÁREA DE MEMBROS
VIEWS.members = async (v, p) => {
  const [classes, courses] = await Promise.all([api.myClasses(), api.listCourses()]);
  const head = `<div class="page-h"><span class="muted small">Olá, ${esc(first(S.user.full_name) || 'aluno(a)')}</span><h1>Materiais da turma</h1></div>`;
  if (!classes.length) { v.innerHTML = `${head}<div class="empty"><div class="big">${ico('file')}</div><h2>Você ainda não está em nenhuma turma</h2><p class="muted">Os materiais aparecem aqui assim que a HorseUp incluir você em uma turma.</p></div>`; return; }
  const cur = classes.find(c => c.id === p.classId) || classes[0];
  const mats = await api.listMaterials(cur.id);
  const cs = courses.filter(c => cur.courseIds.includes(c.id));
  v.innerHTML = `${head}
    ${classes.length > 1 ? `<div class="chips">${classes.map(c => `<button class="chip ${c.id === cur.id ? 'on' : ''}" data-a="go" data-v="members" data-c="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>` : ''}
    <div class="card" style="margin-bottom:20px"><h2>${esc(cur.name)}</h2>${cur.description ? `<p class="muted">${esc(cur.description)}</p>` : ''}
      ${cs.length ? `<div class="row small"><b>Cursos desta turma:</b>${cs.map(c => `<button class="chip static" data-a="openCourse" data-id="${esc(c.id)}">${esc(c.title)}</button>`).join('')}</div>` : ''}</div>
    ${mats.length ? `<div class="files">${mats.map(fileCard).join('')}</div>` : '<div class="empty"><p class="muted">Nenhum material publicado nesta turma ainda.</p></div>'}`;
};
const fileCard = (m, admin) => `<div class="file"><span class="ext" style="background:${EXT_COLOR[ext(m.file_name)] || 'var(--accent)'}">${esc(ext(m.file_name))}</span>
  <div style="flex:1"><h3>${esc(m.title)}</h3>${m.description ? `<p>${esc(m.description)}</p>` : ''}<p class="small">${esc(fmtSize(m.size_bytes))} · ${esc(fmtDate(m.created_at))}</p>
  <div class="row"><button class="btn primary sm" data-a="openFile" data-path="${esc(m.file_path)}" data-n="${esc(m.file_name)}">Abrir</button>${admin === true ? `<button class="btn danger sm" data-a="delMaterial" data-id="${esc(m.id)}" data-path="${esc(m.file_path)}">Excluir</button>` : ''}</div></div></div>`;

// ---------------------------------------------------------------- PAINEL ADMIN
const ATABS = [['overview', 'Visão geral'], ['inbox', 'Dúvidas dos alunos'], ['students', 'Usuários'], ['classes', 'Turmas'], ['courses', 'Cursos e aulas'], ['materials', 'Materiais da turma'], ['brand', 'Identidade visual']];
VIEWS.admin = async (v, p) => {
  if (!isAdmin()) throw new Error('Acesso restrito à administração.');
  const tab = p.tab || 'overview';
  v.innerHTML = `<div class="admin"><nav class="admin-nav">${ATABS.map(([t, l]) => `<button class="${tab === t ? 'on' : ''}" data-a="go" data-v="admin" data-tab="${t}">${l}${t === 'inbox' ? `<span class="count">${S.newQ || ''}</span>` : ''}</button>`).join('')}</nav><section id="acontent"><div class="loading">Carregando…</div></section></div>`;
  await ADMIN[tab]($('#acontent'), p);
};
const ADMIN = {};
ADMIN.overview = async (el) => {
  const [courses, classes, students, newQ] = await Promise.all([api.listCourses(), api.listClasses(), api.listStudents(), api.countNewQuestions()]);
  const nLessons = courses.reduce((a, c) => a + c.lessonIds.length, 0), nStud = students.filter(s => s.role !== 'admin').length;
  el.innerHTML = `<h1>Painel da escola</h1><p class="muted">Tudo o que seus alunos veem é configurado aqui.</p>
    ${newQ ? `<button class="notice" data-a="go" data-v="admin" data-tab="inbox">${ico('chat', 20)}<span><b>${newQ} dúvida${newQ > 1 ? 's' : ''} nova${newQ > 1 ? 's' : ''} de alunos</b> esperando resposta.</span>${ico('next', 18)}</button>` : ''}
    <div class="kpis"><div class="kpi"><b>${courses.length}</b>cursos</div><div class="kpi"><b>${nLessons}</b>aulas</div><div class="kpi"><b>${classes.length}</b>turmas</div><div class="kpi"><b>${nStud}</b>alunos</div></div>
    <div class="card"><h3>Ordem recomendada para começar</h3><ol class="steps">
      <li><span style="flex:1">Crie um curso, seus módulos e as aulas (vídeo + material complementar)</span><button class="btn sm" data-a="go" data-v="admin" data-tab="courses">Abrir</button></li>
      <li><span style="flex:1">Crie uma turma e marque quais cursos ela libera</span><button class="btn sm" data-a="go" data-v="admin" data-tab="classes">Abrir</button></li>
      <li><span style="flex:1">Cadastre os alunos e coloque cada um na turma: eles recebem o e-mail para criar a senha</span><button class="btn sm" data-a="go" data-v="admin" data-tab="students">Abrir</button></li>
      <li><span style="flex:1">Publique os arquivos exclusivos de cada turma</span><button class="btn sm" data-a="go" data-v="admin" data-tab="materials">Abrir</button></li>
      <li><span style="flex:1">Responda as dúvidas que os alunos mandam pelas aulas</span><button class="btn sm" data-a="go" data-v="admin" data-tab="inbox">Abrir</button></li>
    </ol></div>`;
};

// --- Dúvidas dos alunos (caixa de entrada privada)
ADMIN.inbox = async (el, p) => {
  const all = await api.listQuestions();
  const f = p.f || 'new';
  const F = { new: ['Novas', q => !q.admin_read], open: ['Sem resposta', q => !q.answer], done: ['Respondidas', q => !!q.answer], all: ['Todas', () => true] };
  const list = all.filter(F[f][1]);
  el.innerHTML = `<h1>Dúvidas dos alunos</h1><p class="muted">Mensagens que os alunos escrevem na tela das aulas. <b>Só administradores veem.</b> Sua resposta aparece para o aluno na própria aula e em "Conta → Minhas dúvidas".</p>
    <div class="chips">${Object.entries(F).map(([k, [l, fn]]) => `<button class="chip ${k === f ? 'on' : ''}" data-a="go" data-v="admin" data-tab="inbox" data-f="${k}">${l} <span class="muted">${all.filter(fn).length}</span></button>`).join('')}</div>
    ${list.length ? list.map(q => `<article class="msg ${q.admin_read ? '' : 'unread'}">
      <header><span class="avatar sm">${esc((q.author_name || '?').slice(0, 1).toUpperCase())}</span><div class="grow"><b>${esc(q.author_name || 'Aluno')}</b> <span class="muted small">${esc(q.author_email)}</span>
        <div class="small muted">${esc(new Date(q.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))} · ${q.lesson_id && q.course_id ? `<a href="#" data-a="go" data-v="lesson" data-id="${esc(q.course_id)}" data-l="${esc(q.lesson_id)}">${esc(q.course_title)} › ${esc(q.lesson_title)}</a>` : esc((q.course_title ? q.course_title + ' › ' : '') + (q.lesson_title || 'aula excluída'))}</div></div>
        ${q.admin_read ? '' : '<span class="badge warn">Nova</span>'}${q.answer ? '<span class="badge ok">Respondida</span>' : ''}</header>
      <p class="msg-body">${esc(q.body)}</p>
      <form data-f="answer"><input type="hidden" name="id" value="${esc(q.id)}"><label class="small muted" for="ans-${esc(q.id)}">${q.answer ? 'Sua resposta (pode editar)' : 'Responder ao aluno'}</label>
        <textarea id="ans-${esc(q.id)}" name="answer" maxlength="4000" required placeholder="Escreva a resposta…">${esc(q.answer || '')}</textarea>
        <div class="row"><button class="btn primary sm">${q.answer ? 'Atualizar resposta' : 'Enviar resposta'}</button>
          <button type="button" class="btn sm" data-a="markQ" data-id="${esc(q.id)}" data-r="${q.admin_read ? '0' : '1'}">${q.admin_read ? 'Marcar como nova' : 'Marcar como lida'}</button>
          <span class="spacer"></span><button type="button" class="btn danger sm" data-a="delQ" data-id="${esc(q.id)}">Excluir</button></div></form>
    </article>`).join('') : `<div class="empty"><div class="big">${ico('chat')}</div><p class="muted">${f === 'new' ? 'Nenhuma dúvida nova. Tudo em dia!' : 'Nada por aqui.'}</p></div>`}`;
};

// --- Identidade visual
const SW = ['#ff6b3d', '#ff4f8b', '#7c5cff', '#2e8bff', '#1fb980', '#ffc93c', '#16121d', '#ffffff'];
ADMIN.brand = async (el) => {
  const s = S.settings;
  const img = (k, label, hint) => `<div class="field"><label>${label}</label><input type="file" accept="image/*" data-up="${k}"><div class="hint">${hint}</div>
    <input type="hidden" name="${k}" value="${esc(s[k] || '')}"><img class="thumb ${s[k] ? '' : 'hidden'}" id="th-${k}" src="${esc(s[k] || '')}" alt="">
    ${s[k] ? `<button type="button" class="btn ghost sm" style="margin-top:6px" data-a="clearImg" data-k="${k}">Remover</button>` : ''}</div>`;
  const col = (k, label) => `<div class="field"><label for="c-${k}">${label}</label><div class="row"><input type="color" id="c-${k}" name="${k}" value="${esc(s[k] || '#000000')}" data-live="${k}"><span class="code">${esc(s[k] || '')}</span></div>
    <div class="swatches">${SW.map(c => `<button type="button" style="background:${c}" data-a="swatch" data-k="${k}" data-c="${c}" aria-label="${c}"></button>`).join('')}</div></div>`;
  el.innerHTML = `<h1>Identidade visual</h1><p class="muted">Deixe a plataforma com a cara da sua escola. As mudanças aparecem na hora para você; clique em salvar para valer para todos.</p>
    <form data-f="brand" class="card">
      <div class="grid2"><div class="field"><label for="b-name">Nome da plataforma</label><input id="b-name" name="platform_name" type="text" value="${esc(s.platform_name)}" required></div>
      <div class="field"><label for="b-sup">Contato de suporte</label><input id="b-sup" name="support_contact" type="text" value="${esc(s.support_contact)}" placeholder="WhatsApp ou e-mail"></div></div>
      <div class="field"><label for="b-tag">Texto ao lado da logo (opcional)</label><input id="b-tag" name="logo_tagline" type="text" value="${esc(s.logo_tagline)}" placeholder="Ex.: Academy"></div>
      <div class="grid2">${img('logo_url', 'Logomarca', 'PNG com fundo transparente fica melhor. Altura exibida: 32px.')}${img('favicon_url', 'Ícone da aba (favicon)', 'Imagem quadrada, ex.: 256×256.')}</div>
      ${img('banner_url', 'Banner de boas-vindas', 'Aparece no topo da tela inicial e no login. Sugestão: 1600×600. Sem banner, usamos um fundo colorido com as cores da marca.')}
      <div class="grid2">${col('primary_color', 'Cor principal')}${col('accent_color', 'Cor de destaque')}</div>
      ${col('bg_color', 'Cor de fundo (escura ou clara — o texto se ajusta sozinho)')}
      <div class="field"><label for="b-wt">Título de boas-vindas</label><input id="b-wt" name="welcome_title" type="text" value="${esc(s.welcome_title)}"></div>
      <div class="field"><label for="b-wx">Texto de boas-vindas</label><textarea id="b-wx" name="welcome_text">${esc(s.welcome_text)}</textarea></div>
      <label class="check"><input type="checkbox" name="watermark" ${s.watermark !== false ? 'checked' : ''}> Mostrar marca d'água com o e-mail do aluno sobre o vídeo (desencoraja gravação de tela)</label>
      <div class="modal-f"><button type="button" class="btn ghost" data-a="go" data-v="admin" data-tab="brand">Descartar</button><button class="btn primary">Salvar identidade visual</button></div>
    </form>`;
};

// --- Cursos
ADMIN.courses = async (el, p) => {
  if (p.course) return courseEditor(el, p.course);
  const courses = await api.listCourses();
  el.innerHTML = `<div class="row" style="margin-bottom:16px"><h1 style="margin:0">Cursos e aulas</h1><span class="spacer"></span><button class="btn primary" data-a="courseForm">+ Novo curso</button></div>
    ${courses.length ? courses.map(c => `<div class="list-item"><img src="${esc(cover(c))}" alt=""><div class="grow"><b>${esc(c.title)}</b><div class="small muted">${c.modules.length} módulos · ${c.lessonIds.length} aulas · posição ${c.position ?? 0}</div></div>
      <span class="badge ${c.published ? 'ok' : 'warn'}">${c.published ? 'Publicado' : 'Rascunho'}</span>
      <button class="btn primary sm" data-a="go" data-v="admin" data-tab="courses" data-course="${esc(c.id)}">Módulos e aulas</button>
      <button class="btn sm" data-a="courseForm" data-id="${esc(c.id)}">Editar</button><button class="btn danger sm" data-a="delCourse" data-id="${esc(c.id)}">Excluir</button></div>`).join('')
      : '<div class="empty"><div class="big">+</div><p>Crie seu primeiro curso.</p></div>'}`;
  el._courses = courses;
};
async function courseEditor(el, id) {
  const c = await api.getCourseTree(id);
  el.innerHTML = `<button class="btn ghost sm" data-a="go" data-v="admin" data-tab="courses">‹ Todos os cursos</button>
    <div class="row" style="margin:16px 0"><h1 style="margin:0">${esc(c.title)}</h1><span class="spacer"></span><button class="btn" data-a="openCourse" data-id="${esc(c.id)}">Ver como aluno</button><button class="btn primary" data-a="moduleForm" data-course="${esc(c.id)}">+ Módulo</button></div>
    ${c.modules.length ? c.modules.map((m, i) => `<div class="tree-mod"><header><span class="mnum">${i + 1}</span><h3>${esc(m.title)}</h3>
        <button class="icon-btn" data-a="moveMod" data-id="${esc(m.id)}" data-d="-1" aria-label="Subir">↑</button><button class="icon-btn" data-a="moveMod" data-id="${esc(m.id)}" data-d="1" aria-label="Descer">↓</button>
        <button class="btn sm" data-a="moduleForm" data-course="${esc(c.id)}" data-id="${esc(m.id)}">Renomear</button><button class="btn danger sm" data-a="delModule" data-id="${esc(m.id)}">Excluir</button>
        <button class="btn primary sm" data-a="lessonForm" data-mod="${esc(m.id)}">+ Aula</button></header>
      ${m.lessons.map(l => `<div class="tree-les"><span class="tick">▶</span><div class="grow"><b>${esc(l.title)}</b> <span class="small muted">${l.duration_min ? l.duration_min + ' min' : ''}</span></div>
        ${l.video_type === 'embed' ? (l.embed_url ? '<span class="badge ok">Vídeo externo</span>' : '<span class="badge warn">Sem vídeo</span>') : (l.video_path ? '<span class="badge ok">Vídeo enviado</span>' : '<span class="badge warn">Sem vídeo</span>')}${(l.lesson_files || []).length ? `<span class="badge">${l.lesson_files.length} material${l.lesson_files.length > 1 ? 'is' : ''}</span>` : ''}
        <button class="icon-btn" data-a="moveLes" data-id="${esc(l.id)}" data-mod="${esc(m.id)}" data-d="-1" aria-label="Subir">↑</button><button class="icon-btn" data-a="moveLes" data-id="${esc(l.id)}" data-mod="${esc(m.id)}" data-d="1" aria-label="Descer">↓</button>
        <button class="btn sm" data-a="lessonForm" data-mod="${esc(m.id)}" data-id="${esc(l.id)}">Editar</button><button class="btn danger sm" data-a="delLesson" data-id="${esc(l.id)}">Excluir</button></div>`).join('') || '<div class="tree-les muted small">Nenhuma aula ainda.</div>'}</div>`).join('')
      : '<div class="empty"><p>Comece criando um módulo (ex.: "Boas-vindas").</p></div>'}`;
  CUR.course = c;
}
const CUR = { course: null };

// --- Turmas
ADMIN.classes = async (el) => {
  const [classes, courses] = await Promise.all([api.listClasses(), api.listCourses()]);
  CUR.classes = classes; CUR.courses = courses;
  el.innerHTML = `<div class="row" style="margin-bottom:6px"><h1 style="margin:0">Turmas</h1><span class="spacer"></span><button class="btn primary" data-a="classForm">+ Nova turma</button></div>
    <p class="muted">Cada turma libera os cursos que você marcar e tem seus próprios materiais. Para colocar alunos numa turma, use <b>Usuários</b>.</p>
    ${classes.length ? classes.map(c => `<div class="list-item"><div class="grow"><b>${esc(c.name)}</b><div class="small muted">${esc(c.description)}</div>
        <div class="row small" style="margin-top:6px">${c.courseIds.map(id => courses.find(k => k.id === id)).filter(Boolean).map(k => `<span class="chip static">${esc(k.title)}</span>`).join('') || '<span class="muted">Nenhum curso vinculado</span>'}</div></div>
      <span class="badge">${c.studentIds.length} aluno${c.studentIds.length === 1 ? '' : 's'}</span><button class="btn sm" data-a="classForm" data-id="${esc(c.id)}">Editar</button><button class="btn danger sm" data-a="delClass" data-id="${esc(c.id)}">Excluir</button></div>`).join('')
      : '<div class="empty"><p>Crie a primeira turma.</p></div>'}`;
};

// --- Alunos
ADMIN.students = async (el) => {
  const [students, classes] = await Promise.all([api.listStudents(), api.listClasses()]);
  CUR.students = students; CUR.classes = classes;
  const cname = id => classes.find(c => c.id === id)?.name || '—';
  const pending = students.filter(s => !s.password_set).length;
  el.innerHTML = `<div class="row" style="margin-bottom:6px"><h1 style="margin:0">Usuários</h1><span class="spacer"></span><button class="btn primary" data-a="userForm">+ Cadastrar usuário</button></div>
    <p class="muted">Só a administração cria contas. Ao cadastrar, a pessoa recebe um <b>e-mail com o link para criar a senha</b>, e você recebe um <b>código de reserva</b> para mandar por WhatsApp se o e-mail não chegar.${pending ? ` <b>${pending}</b> aguardando o primeiro acesso.` : ''}</p>
    <form class="card row" data-f="enroll" style="margin-bottom:20px"><b style="flex:1 1 100%">Incluir alguém já cadastrado em uma turma</b><input name="email" type="email" placeholder="E-mail do usuário" required style="flex:2 1 220px" aria-label="E-mail do usuário">
      <select name="class" required style="flex:1 1 180px" aria-label="Turma">${classes.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select><button class="btn" ${classes.length ? '' : 'disabled'}>Incluir na turma</button></form>
    <input type="search" placeholder="Buscar por nome ou e-mail…" data-filter="#stud-tbl" style="margin-bottom:12px" aria-label="Buscar usuários">
    <div class="card" style="padding:8px 16px"><table class="tbl" id="stud-tbl"><thead><tr><th>Nome</th><th>Situação</th><th>Turmas</th><th>Ações</th></tr></thead><tbody>
    ${students.map(s => `<tr data-q="${esc(((s.full_name || '') + ' ' + s.email).toLowerCase())}"><td><b>${esc(s.full_name || '—')}</b><div class="small muted">${esc(s.email)}</div></td>
      <td>${s.role === 'admin' ? '<span class="badge ok">Administrador</span> ' : ''}${s.password_set ? '<span class="badge ok">Ativo</span>' : '<span class="badge warn">Aguardando 1º acesso</span>'}</td>
      <td><div class="row" style="gap:6px">${s.classIds.map(id => `<span class="chip static">${esc(cname(id))}<button data-a="unenroll" data-c="${esc(id)}" data-u="${esc(s.id)}" aria-label="Remover da turma">×</button></span>`).join('') || '<span class="muted small">Sem turma</span>'}</div></td>
      <td>${s.id === S.user.id ? '<span class="badge">Você</span>' : `<div class="row" style="gap:6px">
        <button class="btn sm" data-a="newCode" data-u="${esc(s.id)}">${s.password_set ? 'Gerar código p/ nova senha' : 'Novo código de acesso'}</button>
        <button class="btn sm" data-a="role" data-u="${esc(s.id)}" data-r="${s.role === 'admin' ? 'student' : 'admin'}">${s.role === 'admin' ? 'Tornar aluno' : 'Tornar admin'}</button>
        <button class="btn danger sm" data-a="delUser" data-u="${esc(s.id)}">Excluir</button></div>`}</td></tr>`).join('')}
    </tbody></table></div>`;
};
function showAccessCode(r, name) {
  const link = location.origin + location.pathname.replace(/demo\/?$/, '');
  const txt = `Olá${name ? ' ' + first(name) : ''}! Seu acesso à ${S.settings.platform_name || 'plataforma'} está pronto.\n\n1) Acesse: ${link}\n2) Clique em "Primeiro acesso"\n3) Informe seu e-mail (${r.email}) e o código: ${r.code}\n4) Crie a sua senha\n\nO código vale até ${fmtDate(r.expires_at)}.`;
  CUR.lastInvite = txt;
  const head = r.emailed
    ? `<p><b>E-mail enviado</b> para <b>${esc(r.email)}</b> com o link para criar a senha <b>e o código de primeiro acesso</b>. Peça para a pessoa olhar também a caixa de spam.</p><p class="muted small">Se o e-mail não chegar, envie a mensagem abaixo por WhatsApp. O código vale até ${esc(fmtDate(r.expires_at))}.</p>`
    : `<p>Envie este código para <b>${esc(r.email)}</b>. Ele vale até <b>${esc(fmtDate(r.expires_at))}</b> e só pode ser usado uma vez.</p>${api.mode === 'supabase' ? '<p class="hint">O envio automático por e-mail ainda não está ativo (falta configurar o Gmail no Supabase). Por enquanto, mande o código.</p>' : ''}`;
  modal(r.emailed ? 'Convite enviado' : 'Código de primeiro acesso', `${head}
    <p style="text-align:center;margin:18px 0"><span class="code" style="font-size:28px;padding:10px 18px">${esc(r.code)}</span></p>
    <label for="inv">Mensagem pronta (WhatsApp ou e-mail)</label><textarea id="inv" readonly style="min-height:190px">${esc(txt)}</textarea>
    <p class="hint">Por segurança, este código não fica visível depois. Se perder, gere um novo na lista de usuários.</p>
    <div class="modal-f"><button class="btn primary" data-a="copyInvite">Copiar mensagem</button><button class="btn ghost" data-a="closeModal">Fechar</button></div>`);
}
function userFormHTML(classes) {
  return `<form data-f="createUser">
    <div class="field"><label for="un">Nome completo</label><input id="un" name="full_name" type="text" required autocomplete="off"></div>
    <div class="field"><label for="ue">E-mail</label><input id="ue" name="email" type="email" required autocomplete="off"><div class="hint">É com este e-mail que a pessoa vai entrar.</div></div>
    <div class="field"><label>Perfil</label>
      <label class="check"><input type="radio" name="role" value="student" checked> Aluno(a): vê só os cursos e materiais das turmas dele(a)</label>
      <label class="check"><input type="radio" name="role" value="admin"> Administrador(a): acesso total ao painel</label></div>
    <div class="field"><label>Turmas</label>${classes.map(c => `<label class="check"><input type="checkbox" name="classes" value="${esc(c.id)}"> ${esc(c.name)}</label>`).join('') || '<p class="muted small">Nenhuma turma criada ainda. Você pode incluir depois.</p>'}</div>
    <div class="modal-f"><button type="button" class="btn ghost" data-a="closeModal">Cancelar</button><button class="btn primary">Cadastrar e gerar código</button></div></form>`;
}
// --- Materiais
ADMIN.materials = async (el, p) => {
  const classes = await api.listClasses();
  if (!classes.length) { el.innerHTML = '<h1>Materiais</h1><div class="empty"><p>Crie uma turma primeiro.</p><button class="btn primary" data-a="go" data-v="admin" data-tab="classes">Ir para turmas</button></div>'; return; }
  const cur = classes.find(c => c.id === p.classId) || classes[0];
  const mats = await api.listMaterials(cur.id);
  el.innerHTML = `<h1>Materiais exclusivos</h1><p class="muted">Arquivos aparecem só para os alunos da turma escolhida.</p>
    <div class="chips">${classes.map(c => `<button class="chip ${c.id === cur.id ? 'on' : ''}" data-a="go" data-v="admin" data-tab="materials" data-c="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>
    <form class="card" data-f="material" style="margin-bottom:20px"><input type="hidden" name="class" value="${esc(cur.id)}"><h3>Enviar para: ${esc(cur.name)}</h3>
      <div class="grid2"><div class="field"><label for="mt">Título</label><input id="mt" name="title" type="text" placeholder="Se vazio, usa o nome do arquivo"></div>
      <div class="field"><label for="mf">Arquivo(s)</label><input id="mf" name="files" type="file" multiple required></div></div>
      <div class="field"><label for="md">Descrição (opcional)</label><input id="md" name="description" type="text"></div>
      <div class="prog hidden"><i></i></div><div class="small muted" id="mprog"></div>
      <div class="modal-f"><button class="btn primary">Enviar arquivos</button></div></form>
    ${mats.length ? `<div class="files">${mats.map(m => fileCard(m, true)).join('')}</div>` : '<div class="empty"><p class="muted">Nenhum material nesta turma.</p></div>'}`;
};

// ---------------------------------------------------------------- formulários (modais)
function courseFormHTML(c = {}) {
  return `<form data-f="course"><input type="hidden" name="id" value="${esc(c.id || '')}">
    <div class="field"><label for="ct">Título</label><input id="ct" name="title" type="text" required value="${esc(c.title)}"></div>
    <div class="field"><label for="cd">Descrição</label><textarea id="cd" name="description">${esc(c.description)}</textarea></div>
    <div class="grid2"><div class="field"><label for="cc">Capa (vertical, ex.: 500×700)</label><input id="cc" type="file" accept="image/*" name="cover"><div class="hint">Sem capa, geramos uma colorida automaticamente.</div></div>
    <div class="field"><label for="cp">Ordem na vitrine</label><input id="cp" name="position" type="number" value="${esc(c.position ?? 0)}"></div></div>
    <label class="check"><input type="checkbox" name="published" ${c.published !== false ? 'checked' : ''}> Publicado (visível para os alunos das turmas vinculadas)</label>
    <div class="prog hidden"><i></i></div>
    <div class="modal-f"><button type="button" class="btn ghost" data-a="closeModal">Cancelar</button><button class="btn primary">Salvar curso</button></div></form>`;
}
function lessonFormHTML(l, modId) {
  l = l || { video_type: 'upload' };
  return `<form data-f="lesson"><input type="hidden" name="id" value="${esc(l.id || '')}"><input type="hidden" name="module_id" value="${esc(modId)}">
    <div class="field"><label for="lt">Título da aula</label><input id="lt" name="title" type="text" required value="${esc(l.title)}"></div>
    <div class="field"><label for="ld">Descrição / resumo</label><textarea id="ld" name="description">${esc(l.description)}</textarea></div>
    <div class="field"><label>Origem do vídeo</label>
      <label class="check"><input type="radio" name="video_type" value="upload" ${l.video_type !== 'embed' ? 'checked' : ''} data-a="vtype"> Enviar arquivo de vídeo (fica guardado na sua plataforma)</label>
      <label class="check"><input type="radio" name="video_type" value="embed" ${l.video_type === 'embed' ? 'checked' : ''} data-a="vtype"> Link de player (Panda Video, Bunny Stream, Vimeo, YouTube não listado)</label></div>
    <div class="field" id="vt-upload" ${l.video_type === 'embed' ? 'hidden' : ''}><label for="lv">Arquivo de vídeo (MP4)</label><input id="lv" type="file" name="video" accept="video/*">
      <div class="hint">${l.video_path ? 'Já existe um vídeo nesta aula. Envie outro só se quiser substituir.' : 'MP4 em 720p ou 1080p é o ideal.'}</div></div>
    <div class="field" id="vt-embed" ${l.video_type === 'embed' ? '' : 'hidden'}><label for="le2">Link de incorporação (embed)</label><input id="le2" name="embed_url" type="url" value="${esc(l.embed_url)}" placeholder="https://player-vz-....tv.pandavideo.com.br/embed/?v=...">
      <div class="hint">Nesses serviços, ative "restrição de domínio" para o vídeo só tocar dentro da sua plataforma.</div></div>
    <div class="field"><label for="lm">Duração (minutos)</label><input id="lm" name="duration_min" type="number" min="0" value="${esc(l.duration_min ?? '')}"></div>
    <div class="field lf-box"><label for="lx">Material complementar desta aula</label>
      ${(l.lesson_files || []).map(x => `<div class="lf-row"><span class="ext sm" style="background:${EXT_COLOR[ext(x.file_name)] || 'var(--accent)'}">${esc(ext(x.file_name))}</span><span class="grow">${esc(x.title)} <span class="muted small">${esc(fmtSize(x.size_bytes))}</span></span><button type="button" class="btn danger sm" data-a="delLessonFile" data-id="${esc(x.id)}" data-path="${esc(x.file_path)}">Excluir</button></div>`).join('')}
      <input id="lx" type="file" name="extras" multiple><div class="hint">PDF, slides, planilhas, imagens, áudios… Você pode escolher vários de uma vez. Só os alunos com acesso ao curso conseguem abrir.</div></div>
    <div class="prog hidden"><i></i></div><div class="small muted" id="lprog"></div>
    <div class="modal-f"><button type="button" class="btn ghost" data-a="closeModal">Cancelar</button><button class="btn primary">Salvar aula</button></div></form>`;
}
function classFormHTML(c = {}, courses) {
  return `<form data-f="class"><input type="hidden" name="id" value="${esc(c.id || '')}">
    <div class="field"><label for="kn">Nome da turma</label><input id="kn" name="name" type="text" required value="${esc(c.name)}" placeholder="Ex.: Turma Janeiro 2027"></div>
    <div class="field"><label for="kd">Descrição</label><input id="kd" name="description" type="text" value="${esc(c.description)}"></div>
    <input type="hidden" name="access_code" value="${esc(c.access_code || genCode() + genCode())}">
    <div class="field"><label>Cursos liberados para esta turma</label>${courses.map(k => `<label class="check"><input type="checkbox" name="courses" value="${esc(k.id)}" ${(c.courseIds || []).includes(k.id) ? 'checked' : ''}> ${esc(k.title)}</label>`).join('') || '<p class="muted small">Crie cursos primeiro.</p>'}</div>
    <div class="modal-f"><button type="button" class="btn ghost" data-a="closeModal">Cancelar</button><button class="btn primary">Salvar turma</button></div></form>`;
}
function setProg(form, f, label) {
  const bar = form.querySelector('.prog'); if (!bar) return;
  bar.classList.remove('hidden'); bar.firstElementChild.style.width = Math.round(f * 100) + '%';
  const t = form.querySelector('#lprog,#mprog'); if (t && label) t.textContent = label + ' ' + Math.round(f * 100) + '%';
}
const busy = (form, on) => form.querySelectorAll('button').forEach(b => b.disabled = on);
const imgPath = (prefix, file) => `${prefix}/${newId()}.${ext(file.name) || 'png'}`;

// ---------------------------------------------------------------- ações (cliques)
const ACT = {
  openCourse: async d => {
    const [t, prog, last] = await Promise.all([api.getCourseTree(d.id), api.myProgress(), api.lastWatched()]);
    const pos = where(t, last.find(x => x.course_id === d.id)?.lesson_id, prog);
    if (!pos) return toast('Este curso ainda não tem aulas.');
    go('lesson', { id: d.id, l: pos.l.id });
  },
  autoplay: (d, el) => { try { localStorage.setItem('autoplay', el.checked ? '1' : '0'); } catch (_) {} toast(el.checked ? 'Autoplay ligado: a próxima aula começa sozinha.' : 'Autoplay desligado.'); },
  delComment: async d => { if (!await ask('Excluir este comentário?')) return; await api.deleteComment(d.id); go('lesson', { ...S.p }); },
  search: async () => {
    modal('Buscar aulas', `<input type="search" id="q" placeholder="Nome da aula, módulo ou curso" aria-label="Buscar"><div id="qres" class="qres"><p class="muted small">Carregando…</p></div>`);
    const courses = await api.listCourses();
    const trees = await Promise.all(courses.map(c => api.getCourseTree(c.id)));
    const items = trees.flatMap(t => t.modules.flatMap(m => m.lessons.map(l => ({ t, m, l }))));
    const draw = () => {
      const box = $('#qres'); if (!box) return;
      const q = ($('#q')?.value || '').toLowerCase().trim();
      const r = (q ? items.filter(x => (x.l.title + ' ' + x.m.title + ' ' + x.t.title).toLowerCase().includes(q)) : items).slice(0, 30);
      box.innerHTML = r.map(x => `<button class="qitem" data-a="go" data-v="lesson" data-id="${esc(x.t.id)}" data-l="${esc(x.l.id)}"><img src="${esc(cover(x.t))}" alt=""><span><b>${esc(x.l.title)}</b><small class="muted">${esc(x.t.title)} · ${esc(x.m.title)}</small></span></button>`).join('') || '<p class="muted small">Nada encontrado.</p>';
    };
    draw(); $('#q')?.addEventListener('input', draw);
  },
  go: d => go(d.v, { id: d.id, l: d.l, tab: d.tab, course: d.course, classId: d.c, h: d.h, f: d.f }),
  closeModal, askYes: () => { const r = askResolve; askResolve = null; closeModal(); r && r(true); },
  logout: async () => { await api.signOut(); S.user = null; loginTab = 'in'; render(); },
  loginTab: d => { loginTab = d.t; render(); },
  demoSwitch: async d => {
    if ((d.e === 'admin@demo.com') === isAdmin()) return;
    await api.signOut(); S.user = await api.signIn(d.e, 'demo123');
    go(isAdmin() ? 'admin' : 'home');
    toast(isAdmin() ? 'Agora você está vendo o painel do administrador.' : 'Agora você está vendo a área do aluno.');
  },
  demoLogin: async d => { try { afterLogin(await api.signIn(d.e, 'demo123')); } catch (e) { fail(e); } },
  rail: d => { const r = document.getElementById(d.r); r && r.scrollBy({ left: r.clientWidth * 0.8 * Number(d.d), behavior: 'smooth' }); },
  toggleDone: async (d, el) => {
    const was = S.progress.has(d.l);
    try {
      await api.setProgress(d.l, !was);
      if (!was) { confetti(); toast('Aula concluída! Mandou bem!'); }
      if (!was && d.next) setTimeout(() => go('lesson', { id: d.id, l: d.next }), 900); else go('lesson', { id: d.id, l: d.l });
    } catch (e) { fail(e); }
  },
  openFile: async d => {
    try {
      const url = d.path ? await api.signedUrl(d.b || 'materials', d.path, 120) : null;
      if (!url) return toast('Este é um arquivo de exemplo da demonstração.');
      const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
    } catch (e) { fail(e); }
  },
  markQ: async d => { await api.markQuestion(d.id, d.r === '1'); await refreshBadges(); go('admin', { ...S.p }); },
  delQ: async d => { if (!await ask('Excluir esta mensagem? O aluno também deixa de ver a dúvida e a resposta.')) return; await api.deleteQuestion(d.id); toast('Mensagem excluída.'); await refreshBadges(); go('admin', { ...S.p }); },
  // marca
  swatch: d => { const i = document.querySelector(`[name="${d.k}"][type=color]`); i.value = d.c; i.dispatchEvent(new Event('input', { bubbles: true })); },
  clearImg: (d, el) => { const f = el.closest('.field'); f.querySelector('input[type=hidden]').value = ''; f.querySelector('.thumb').classList.add('hidden'); el.remove(); },
  // cursos
  courseForm: async d => {
    const c = d.id ? (await api.listCourses()).find(x => x.id === d.id) : {};
    modal(d.id ? 'Editar curso' : 'Novo curso', courseFormHTML(c));
  },
  delCourse: async d => {
    if (!await ask('Excluir este curso com todos os módulos e aulas? Os vídeos enviados também serão apagados.')) return;
    try { const c = await api.getCourseTree(d.id); await api.removeVideos(c.modules.flatMap(m => m.lessons.map(l => l.video_path))); await api.removeFiles('lesson-files', c.modules.flatMap(m => m.lessons.flatMap(l => (l.lesson_files || []).map(x => x.file_path)))); await api.deleteCourse(d.id); toast('Curso excluído.'); go('admin', { tab: 'courses' }); } catch (e) { fail(e); }
  },
  moduleForm: d => {
    const m = d.id ? CUR.course.modules.find(x => x.id === d.id) : {};
    modal(d.id ? 'Renomear módulo' : 'Novo módulo', `<form data-f="module"><input type="hidden" name="id" value="${esc(m.id || '')}"><input type="hidden" name="course_id" value="${esc(d.course)}">
      <div class="field"><label for="mn">Nome do módulo</label><input id="mn" name="title" type="text" required value="${esc(m.title)}"></div>
      <div class="modal-f"><button type="button" class="btn ghost" data-a="closeModal">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
  },
  delModule: async d => {
    if (!await ask('Excluir este módulo e todas as aulas dele?')) return;
    try { const m = CUR.course.modules.find(x => x.id === d.id); await api.removeVideos(m.lessons.map(l => l.video_path)); await api.removeFiles('lesson-files', m.lessons.flatMap(l => (l.lesson_files || []).map(x => x.file_path))); await api.deleteModule(d.id); go('admin', { tab: 'courses', course: CUR.course.id }); } catch (e) { fail(e); }
  },
  lessonForm: d => {
    const m = CUR.course.modules.find(x => x.id === d.mod);
    const l = d.id ? m.lessons.find(x => x.id === d.id) : null;
    modal(l ? 'Editar aula' : 'Nova aula em "' + m.title + '"', lessonFormHTML(l, d.mod), true);
  },
  vtype: (d, el) => { const up = el.value === 'upload'; $('#vt-upload').hidden = !up; $('#vt-embed').hidden = up; },
  delLesson: async d => {
    if (!await ask('Excluir esta aula?')) return;
    try { const l = CUR.course.modules.flatMap(m => m.lessons).find(x => x.id === d.id); await api.removeVideos([l?.video_path]); await api.removeFiles('lesson-files', (l?.lesson_files || []).map(x => x.file_path)); await api.deleteLesson(d.id); go('admin', { tab: 'courses', course: CUR.course.id }); } catch (e) { fail(e); }
  },
  delLessonFile: async (d, el) => {
    const row = el.closest('.lf-row');
    try {
      await api.removeFiles('lesson-files', [d.path]); await api.deleteLessonFile(d.id);
      row.remove(); toast('Material excluído.');
      CUR.course.modules.forEach(m => m.lessons.forEach(l => { if (l.lesson_files) l.lesson_files = l.lesson_files.filter(x => x.id !== d.id); }));
    } catch (e) { fail(e); }
  },
  moveMod: d => reorder(CUR.course.modules, d.id, +d.d, api.saveModule),
  moveLes: d => reorder(CUR.course.modules.find(m => m.id === d.mod).lessons, d.id, +d.d, api.saveLesson),
  // turmas
  classForm: d => { const c = d.id ? CUR.classes.find(x => x.id === d.id) : {}; modal(d.id ? 'Editar turma' : 'Nova turma', classFormHTML(c, CUR.courses)); },
  regen: () => { $('#kc').value = genCode(); },
  delClass: async d => {
    if (!await ask('Excluir esta turma? Os alunos perdem o acesso aos cursos dela e os materiais da turma serão apagados.')) return;
    try { const ms = await api.listMaterials(d.id); await api.removeFiles('materials', ms.map(m => m.file_path)); await api.deleteClass(d.id); toast('Turma excluída.'); go('admin', { tab: 'classes' }); } catch (e) { fail(e); }
  },
  copyCode: async d => {
    const link = location.href.split('#')[0];
    const txt = `Olá! Seu acesso à ${S.settings.platform_name || 'plataforma'} está liberado.\n1) Acesse: ${link}\n2) Clique em "Criar conta"\n3) Use o código da turma: ${d.code}`;
    try { await navigator.clipboard.writeText(txt); toast('Convite copiado! É só colar no WhatsApp ou e-mail.'); }
    catch (_) { modal('Convite da turma', `<p class="muted small">Copie o texto abaixo:</p><textarea readonly style="min-height:150px">${esc(txt)}</textarea>`); }
  },
  // alunos
  userForm: async () => { const classes = CUR.classes || await api.listClasses(); modal('Cadastrar usuário', userFormHTML(classes)); },
  newCode: async d => {
    const u = CUR.students.find(x => x.id === d.u);
    if (u.password_set && !await ask(`Gerar um código para ${u.email} criar uma nova senha? A senha atual continua valendo até a pessoa usar o código.`, 'Gerar código')) return;
    try { showAccessCode(await api.newAccessCode(d.u), u.full_name); } catch (e) { fail(e); }
  },
  delUser: async d => {
    const u = CUR.students.find(x => x.id === d.u);
    if (!await ask(`Excluir a conta de ${u.email}? A pessoa perde o acesso e o progresso dela é apagado. Não dá para desfazer.`)) return;
    try { await api.deleteUser(d.u); toast('Usuário excluído.'); go('admin', { tab: 'students' }); } catch (e) { fail(e); }
  },
  copyInvite: async () => { try { await navigator.clipboard.writeText(CUR.lastInvite); toast('Mensagem copiada!'); } catch (_) { const t = $('#inv'); t.select(); toast('Selecione e copie o texto (Ctrl+C).'); } },
  unenroll: async d => { if (!await ask('Remover o aluno desta turma?', 'Remover')) return; try { await api.removeEnrollment(d.c, d.u); go('admin', { tab: 'students' }); } catch (e) { fail(e); } },
  role: async d => { if (!await ask(d.r === 'admin' ? 'Dar acesso total de administrador a esta pessoa?' : 'Remover acesso de administrador?', 'Confirmar')) return; try { await api.setRole(d.u, d.r); go('admin', { tab: 'students' }); } catch (e) { fail(e); } },
  delMaterial: async d => { if (!await ask('Excluir este material?')) return; try { await api.removeFiles('materials', [d.path]); await api.deleteMaterial(d.id); go('admin', { tab: 'materials', classId: S.p.classId }); } catch (e) { fail(e); } },
};
async function reorder(list, id, dir, saveFn) {
  const i = list.findIndex(x => x.id === id), j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  try { await Promise.all(list.map((x, k) => x.position === k ? null : saveFn({ ...x, position: k }))); go('admin', { tab: 'courses', course: CUR.course.id }); } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- envios de formulário
const FORM = {
  ask: async (fd, f) => { await api.askQuestion(fd.get('lesson'), String(fd.get('body')).trim()); toast('Mensagem enviada! A resposta aparece aqui na aula.'); go('lesson', { ...S.p }); },
  answer: async fd => { const a = String(fd.get('answer')).trim(); if (!a) throw new Error('Escreva a resposta.'); await api.answerQuestion(fd.get('id'), a); toast('Resposta enviada ao aluno!'); await refreshBadges(); go('admin', { ...S.p }); },
  comment: async (fd, f) => { await api.addComment(fd.get('lesson'), String(fd.get('body')).trim()); toast('Comentário publicado!'); go('lesson', { ...S.p }); },
  myname: async fd => { const n = String(fd.get('name')).trim(); await api.updateMyName(n); S.user.full_name = n; toast('Nome atualizado!'); render(); },
  login: async fd => afterLogin(await api.signIn(fd.get('email'), fd.get('password'))),
  reset: async fd => { await api.resetPassword(String(fd.get('email')).trim()); toast('Se o e-mail estiver cadastrado, o link chega em instantes. Veja também a caixa de spam.'); loginTab = 'in'; render(); },
  first: async fd => {
    const email = String(fd.get('email')).trim(), pw = String(fd.get('password'));
    if (pw !== String(fd.get('password2'))) throw new Error('As duas senhas não são iguais.');
    await api.firstAccess(email, String(fd.get('code')), pw);
    toast('Senha criada! Bem-vindo(a).');
    afterLogin(await api.signIn(email, pw));
  },
  newpw: async (fd, f) => {
    const pw = String(fd.get('password'));
    if (fd.has('password2') && pw !== String(fd.get('password2'))) throw new Error('As duas senhas não são iguais.');
    await api.updatePassword(pw); await api.markPasswordSet().catch(() => {});
    const wasLink = !!S.mustSetPassword; S.mustSetPassword = false;
    closeModal(); f.reset(); toast('Senha salva!'); if (wasLink) render();
  },
  join: async fd => { const n = await api.joinClass(String(fd.get('code'))); toast('Acesso liberado: ' + n + '!'); confetti(); render(); },
  brand: async (fd, f) => {
    const s = { ...S.settings };
    for (const k of ['platform_name', 'logo_tagline', 'support_contact', 'logo_url', 'favicon_url', 'banner_url', 'primary_color', 'accent_color', 'bg_color', 'welcome_title', 'welcome_text']) s[k] = String(fd.get(k) ?? '');
    s.watermark = fd.get('watermark') === 'on';
    S.settings = await api.saveSettings(s) || s; applyBrand(); toast('Identidade visual salva!'); render();
  },
  course: async (fd, f) => {
    const o = { id: fd.get('id') || undefined, title: fd.get('title'), description: fd.get('description'), position: Number(fd.get('position') || 0), published: fd.get('published') === 'on' };
    const file = f.querySelector('[name=cover]').files[0];
    if (file) { const path = await api.upload('branding', imgPath('covers', file), file, x => setProg(f, x)); o.cover_url = api.publicUrl('branding', path); }
    const saved = await api.saveCourse(o); closeModal(); toast('Curso salvo!');
    go('admin', { tab: 'courses', course: o.id ? undefined : saved.id });
  },
  module: async fd => {
    const c = CUR.course, id = fd.get('id');
    await api.saveModule({ id: id || undefined, course_id: fd.get('course_id'), title: fd.get('title'), ...(id ? {} : { position: c.modules.length }) });
    closeModal(); go('admin', { tab: 'courses', course: c.id });
  },
  lesson: async (fd, f) => {
    const c = CUR.course, id = fd.get('id'), modId = fd.get('module_id');
    const old = id ? c.modules.flatMap(m => m.lessons).find(x => x.id === id) : null;
    const o = { id: id || undefined, module_id: modId, title: fd.get('title'), description: fd.get('description'), video_type: fd.get('video_type'), embed_url: String(fd.get('embed_url') || ''), duration_min: fd.get('duration_min') ? Number(fd.get('duration_min')) : null };
    if (!id) o.position = c.modules.find(m => m.id === modId).lessons.length;
    const file = f.querySelector('[name=video]').files[0];
    if (o.video_type === 'upload' && file) {
      o.video_path = await api.uploadVideo(c.id, file, x => setProg(f, x, 'Enviando vídeo… não feche esta janela.'));
      if (old?.video_path) await api.removeVideos([old.video_path]);
    }
    const saved = await api.saveLesson(o);
    const extras = [...f.querySelector('[name=extras]').files];
    for (let k = 0; k < extras.length; k++) {
      const x = extras[k];
      const path = await api.upload('lesson-files', `${c.id}/${saved.id}/${newId()}-${x.name.replace(/[^\w.-]+/g, '_')}`, x, p => setProg(f, (k + p) / extras.length, `Enviando material ${k + 1} de ${extras.length}…`));
      await api.saveLessonFile({ lesson_id: saved.id, title: x.name.replace(/\.[^.]+$/, ''), file_path: path, file_name: x.name, size_bytes: x.size });
    }
    closeModal(); toast('Aula salva!'); go('admin', { tab: 'courses', course: c.id });
  },
  class: async fd => {
    const o = { id: fd.get('id') || undefined, name: fd.get('name'), description: fd.get('description'), access_code: String(fd.get('access_code')).trim().toUpperCase() };
    const saved = await api.saveClass(o);
    await api.setClassCourses(saved.id, fd.getAll('courses'));
    closeModal(); toast('Turma salva!'); go('admin', { tab: 'classes' });
  },
  createUser: async (fd, f) => {
    const r = await api.createUser({ full_name: String(fd.get('full_name')).trim(), email: String(fd.get('email')).trim(), role: fd.get('role'), class_ids: fd.getAll('classes') });
    toast('Usuário cadastrado!'); await ADMIN.students($('#acontent')); showAccessCode(r, String(fd.get('full_name')));
  },
  enroll: async fd => { await api.addEnrollmentByEmail(fd.get('class'), String(fd.get('email'))); toast('Aluno adicionado à turma!'); go('admin', { tab: 'students' }); },
  material: async (fd, f) => {
    const classId = fd.get('class'), files = [...f.querySelector('[name=files]').files];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const path = await api.upload('materials', `${classId}/${newId()}-${file.name.replace(/[^\w.-]+/g, '_')}`, file, x => setProg(f, (i + x) / files.length, `Enviando ${i + 1} de ${files.length}…`));
      await api.saveMaterial({ class_id: classId, title: (files.length === 1 && fd.get('title')) || file.name.replace(/\.[^.]+$/, ''), description: fd.get('description') || '', file_path: path, file_name: file.name, size_bytes: file.size });
    }
    toast('Materiais publicados!'); go('admin', { tab: 'materials', classId });
  },
};

// ---------------------------------------------------------------- eventos
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const fn = ACT[el.dataset.a]; if (!fn) return;
  if (el.tagName !== 'INPUT') e.preventDefault();
  Promise.resolve(fn(el.dataset, el, e)).catch(fail);
});
document.addEventListener('submit', async e => {
  const f = e.target, fn = FORM[f.dataset.f]; if (!fn) return;
  e.preventDefault(); busy(f, true);
  try { await fn(new FormData(f), f); } catch (err) { fail(err); } finally { if (f.isConnected) busy(f, false); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.live) { // pré-visualização das cores
    const map = { primary_color: '--primary', accent_color: '--accent', bg_color: '--bg' };
    document.documentElement.style.setProperty(map[t.dataset.live], t.value);
    if (t.dataset.live === 'bg_color') document.documentElement.dataset.tone = lum(t.value) > .5 ? 'light' : 'dark';
    const sib = t.parentElement.querySelector('.code'); if (sib) sib.textContent = t.value;
  }
  if ('filtermods' in t.dataset) {
    const q = t.value.toLowerCase().trim();
    $$('.mod').forEach(d => { let any = false; const mOk = d.dataset.q.includes(q); d.querySelectorAll('.les').forEach(b => { const ok = !q || mOk || b.dataset.q.includes(q); b.hidden = !ok; any = any || ok; }); d.hidden = !any; if (q) d.open = any; });
  }
  if (t.dataset.filter) { const q = t.value.toLowerCase(); $$(t.dataset.filter + ' tbody tr').forEach(r => r.hidden = !r.dataset.q.includes(q)); }
});
document.addEventListener('change', async e => {
  const t = e.target; if (!t.dataset.up || !t.files[0]) return;
  const file = t.files[0], field = t.closest('.field');
  try {
    t.disabled = true;
    const path = await api.upload('branding', imgPath('brand', file), file);
    const url = api.publicUrl('branding', path);
    field.querySelector('input[type=hidden]').value = url;
    const th = field.querySelector('.thumb'); th.src = url; th.classList.remove('hidden');
    toast('Imagem enviada. Clique em "Salvar identidade visual".');
  } catch (err) { fail(err); } finally { t.disabled = false; }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if ((e.ctrlKey || e.metaKey) && ['s', 'u'].includes(e.key.toLowerCase()) && $('#player')) e.preventDefault();
});
document.addEventListener('contextmenu', e => { if (e.target.closest('.player')) e.preventDefault(); });
document.addEventListener('dragstart', e => { if (e.target.closest('.player')) e.preventDefault(); });
function askNewPassword(title) {
  S.mustSetPassword = true;
  modal(title, `<form data-f="newpw"><p class="muted">Crie a senha que você vai usar para entrar na ${esc(S.settings.platform_name || 'plataforma')}.</p>
    <div class="field"><label for="np">Nova senha (mín. 8 caracteres)</label><input id="np" name="password" type="password" minlength="8" required autocomplete="new-password"></div>
    <div class="field"><label for="np2">Repita a senha</label><input id="np2" name="password2" type="password" minlength="8" required autocomplete="new-password"></div>
    <div class="modal-f"><button class="btn primary">Salvar senha</button></div></form>`);
}
window.addEventListener('pw-recovery', () => askNewPassword('Criar nova senha'));
// pausa o vídeo quando o aluno sai da aba
document.addEventListener('visibilitychange', () => { if (document.hidden) $$('.player video').forEach(v => v.pause()); });

// ---------------------------------------------------------------- início
(async () => {
  try { S.settings = await api.getSettings(); } catch (e) { console.error(e); }
  applyBrand();
  try { S.user = await api.session(); } catch (e) { console.error(e); }
  await render();
  if (S.user && ['invite', 'recovery', 'signup', 'magiclink'].includes(api.linkType)) askNewPassword(api.linkType === 'recovery' ? 'Criar nova senha' : 'Bem-vindo(a)! Crie sua senha');
})();
}
