{
'use strict';
const D = window.MBK_DATA || {songs: [], compositions: []};
// Apply owner edits from edits.js (made on edit.html). Existing records get only the changed fields,
// new ones (ids from 900000) are added whole, and hidden recordings are left out.
(E => {
  if (!E) return;
  const cs = new Map(D.compositions.map(c => [c.id, c]));
  for (const [id, p] of Object.entries(E.compositions || {})) {
    if (cs.has(+id)) Object.assign(cs.get(+id), p);
    else if (p.title) D.compositions.push(Object.assign({id: +id, title: '', lyrics: ''}, p));
  }
  const ss = new Map(D.songs.map(s => [s.id, s]));
  for (const [id, p] of Object.entries(E.songs || {})) {
    if (ss.has(+id)) Object.assign(ss.get(+id), p);
    else if (p.t) D.songs.push(Object.assign({id: +id, t: '', c: null, r: '', tl: '', ty: '', a: '', cp: '', d: '', acc: [], m: '', yt: '', u: '', de: '', ly: ''}, p));
  }
  const hide = new Set((E.hidden || []).map(Number));
  D.songs = D.songs.filter(s => !hide.has(s.id)).sort((a, b) => a.t.toLowerCase().localeCompare(b.t.toLowerCase()) || a.d.localeCompare(b.d));
})(window.MBK_EDITS);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// Embedding YouTube players works on a normal web host (GitHub Pages). Set
// <html data-embeds="off"> where iframes are not allowed.
const EMBEDS = document.documentElement.dataset.embeds !== 'off';

// Fold spellings so accented and plain forms match both ways: "Tōḍi" = "thodi" = "Todi",
// "kAvavE" = "kāvavē" = "kaavave", "kṛṣṇa" = "krishna", "Lakshmi" = "Laxmi".
const C = 'bcdfghjklmnpqstvxyz';
const fold = s => String(s || '').replace(/[ṛṝṚṜ]/g, 'ri').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/x/g, 'ks').replace(new RegExp(`([${C}])r(?=[${C}])`, 'g'), '$1ri').replace(new RegExp(`([${C}])ru`, 'g'), '$1ri')
  .replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/([kgcjtdpb])h/g, '$1').replace(/sh/g, 's')
  .replace(/w/g, 'v').replace(/(.)\1+/g, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ');
const strip = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const comps = new Map(D.compositions.map(c => [c.id, c]));
const songs = D.songs;
for (const s of songs) {
  s.comp = comps.get(s.c);
  s.y = (s.d || '').slice(0, 4);
  s.accTxt = s.acc.map(([i, n]) => i + ': ' + n.join(', ')).join('; ');
  s.key = fold([s.t, s.comp && s.comp.title, s.r, s.tl, s.ty, s.a, s.cp, s.accTxt, s.y, s.m].join(' '));
  s.deep = fold([s.de, s.ly, s.comp && s.comp.lyrics].join(' '));
}
for (const c of comps.values()) {
  c.recs = songs.filter(s => s.c === c.id);
  const r = c.recs[0] || {};
  c.r = r.r; c.tl = r.tl; c.cp = r.cp;
  c.key = fold([c.title, ...new Set(c.recs.map(s => s.t + ' ' + s.r + ' ' + s.tl + ' ' + s.cp + ' ' + s.a))].join(' '));
  c.deep = fold(c.lyrics);
}

const F = {fr: ['r', 'All ragas'], ft: ['tl', 'All talas'], fy: ['ty', 'All types'], fa: ['a', 'All artists'], fm: ['m', 'Audio and video']};
for (const [id, [k, label]] of Object.entries(F)) {
  const n = {};
  for (const s of songs) if (s[k]) n[s[k]] = (n[s[k]] || 0) + 1;
  $(id).innerHTML = `<option value="">${label}</option>` +
    Object.keys(n).sort((a, b) => a.localeCompare(b)).map(v => `<option value="${esc(v)}">${esc(v)} (${n[v]})</option>`).join('');
}

let view = 'rec', shown = 60, res = [];
const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();

function match(item, terms, deep) {
  return terms.every(t => item.key.includes(t) || (deep && item.deep.includes(t)));
}
function sorter(k) {
  if (k === 'd') return (a, b) => (b.d || '').localeCompare(a.d || '');
  if (k === 'r') return (a, b) => (a.r || '').localeCompare(b.r || '') || a.t.localeCompare(b.t);
  if (k === 'a') return (a, b) => (a.a || '').localeCompare(b.a || '') || a.t.localeCompare(b.t);
  return (a, b) => (a.t || a.title).localeCompare(b.t || b.title, undefined, {sensitivity: 'base'});
}
function hl(text) {
  // Accent-insensitive highlight: "kavave" marks "Kāvavé", and "kāvavē" marks "kAvavE".
  const words = strip($('q').value).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1);
  if (!words.length || !text) return esc(text);
  const re = new RegExp('(' + words.map(w => [...w].map(ch => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\u0300-\\u036f]*').join('')).join('|') + ')', 'giu');
  return String(text).normalize('NFD').split(re).map((p, i) => i % 2 ? '<mark>' + esc(p.normalize('NFC')) + '</mark>' : esc(p.normalize('NFC'))).join('');
}
function run(keep) {
  const terms = fold($('q').value).split(' ').filter(Boolean);
  const deep = $('deep').checked;
  const sel = Object.entries(F).map(([id, [k]]) => [k, $(id).value, $(id)]);
  for (const [, v, el] of sel) el.classList.toggle('on', !!v);
  const recs = songs.filter(s => sel.every(([k, v]) => !v || s[k] === v) && match(s, terms, deep));
  const ids = new Set(recs.map(s => s.c));
  const cs = [...comps.values()].filter(c => c.recs.length && (terms.length ? (ids.has(c.id) || match(c, terms, deep)) : ids.has(c.id)) &&
    sel.every(([k, v]) => !v || c.recs.some(s => s[k] === v)));
  $('nrec').textContent = recs.length; $('ncomp').textContent = cs.length;
  res = view === 'rec' ? recs.sort(sorter($('sort').value)) : cs.sort(sorter('t'));
  if (!keep) shown = 60;
  render(terms);
  try { store && store.setItem('mbk-state', JSON.stringify({q: $('q').value, deep, sort: $('sort').value, view, f: sel.map(x => x[1])})); } catch (e) {}
}

function recRow(s) {
  const yt = s.u ? `<a class="yt" href="${esc(s.u)}" target="_blank" rel="noopener" title="Open on YouTube in a new tab" aria-label="Open ${esc(s.t)} on YouTube in a new tab"><svg viewBox="0 0 28 20" width="28" height="20" aria-hidden="true"><rect width="28" height="20" rx="5" fill="#e00"/><path d="M11 5.5v9l8-4.5z" fill="#fff"/></svg>YouTube</a>` : '';
  return `<li><div class="row" data-go="#song-${s.id}">
    <div><h3><a class="tl" href="#song-${s.id}">${hl(s.t)}</a>${yt}</h3><div class="by">${hl(s.a)}${s.cp && s.cp !== s.a ? ' · composed by ' + hl(s.cp) : ''}</div></div>
    <div class="when">${esc([s.d, s.m].filter(Boolean).join(' · '))}</div>
    <div class="tags">${s.r ? `<span class="tag r" data-f="fr" data-v="${esc(s.r)}">Raga ${hl(s.r)}</span>` : ''}${s.tl ? `<span class="tag" data-f="ft" data-v="${esc(s.tl)}">Tala ${hl(s.tl)}</span>` : ''}${s.ty ? `<span class="tag" data-f="fy" data-v="${esc(s.ty)}">${esc(s.ty)}</span>` : ''}</div></div></li>`;
}
function compRow(c) {
  const artists = [...new Set(c.recs.map(s => s.a))];
  return `<li><div class="row" data-go="#comp-${c.id}">
    <div><h3><a class="tl" href="#comp-${c.id}">${hl(c.title)}</a></h3><div class="by">${c.recs.length} recording${c.recs.length > 1 ? 's' : ''} · ${hl(artists.slice(0, 4).join(', '))}${artists.length > 4 ? ' and others' : ''}</div></div>
    <div class="when">${c.lyrics ? 'Lyrics' : ''}</div>
    <div class="tags">${c.r ? `<span class="tag r" data-f="fr" data-v="${esc(c.r)}">Raga ${hl(c.r)}</span>` : ''}${c.tl ? `<span class="tag" data-f="ft" data-v="${esc(c.tl)}">Tala ${hl(c.tl)}</span>` : ''}</div></div></li>`;
}
function render() {
  const part = res.slice(0, shown);
  $('list').innerHTML = part.map(view === 'rec' ? recRow : compRow).join('');
  $('status').textContent = res.length ? `Showing ${part.length} of ${res.length} ${view === 'rec' ? 'recordings' : 'compositions'}` : 'Nothing matches. Try fewer words, or clear the filters.';
  $('more').hidden = shown >= res.length;
}

function facts(rows) {
  return '<dl class="facts">' + rows.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('') + '</dl>';
}
function showSong(id) {
  const s = songs.find(x => String(x.id) === id); if (!s) return false;
  const lyr = s.comp && s.comp.lyrics || s.ly;
  $('pbody').innerHTML = `<p class="by">${esc(s.ty)}${s.m ? ' · ' + esc(s.m) : ''}</p><h2 id="ptitle">${esc(s.t)}</h2>` +
    facts([['Raga', esc(s.r)], ['Tala', esc(s.tl)], ['Composer', esc(s.cp)], ['Artist', esc(s.a)],
      ['Accompanists', s.acc.map(([i, n]) => esc(i) + ': ' + esc(n.join(', '))).join('<br>')], ['Date', esc(s.d)],
      ['Composition', s.comp ? `<a href="#comp-${s.comp.id}">${esc(s.comp.title)}</a> (${s.comp.recs.length} recordings)` : '']]) +
    `<div class="play">${s.yt && EMBEDS ? `<button class="btn" id="embed" data-yt="${esc(s.yt)}">Play here</button>` : ''}${s.u ? `<a class="btn ${s.yt && EMBEDS ? 'alt' : ''}" href="${esc(s.u)}" target="_blank" rel="noopener">Open on YouTube</a>` : ''}</div><div id="player"></div>` +
    (lyr ? `<h3>Lyrics</h3><div class="lyr">${esc(lyr)}</div>` : '') +
    (s.ly && s.comp && s.comp.lyrics && s.ly !== s.comp.lyrics ? `<h3>Lyrics as given with this recording</h3><div class="lyr">${esc(s.ly)}</div>` : '') +
    (s.de ? `<h3>Notes</h3><div class="desc">${esc(s.de)}</div>` : '');
  return true;
}
function showComp(id) {
  const c = comps.get(+id); if (!c) return false;
  const rs = [...c.recs].sort(sorter('d'));
  $('pbody').innerHTML = `<p class="by">Composition</p><h2 id="ptitle">${esc(c.title)}</h2>` +
    facts([['Raga', esc([...new Set(rs.map(s => s.r))].join(', '))], ['Tala', esc([...new Set(rs.map(s => s.tl))].join(', '))], ['Composer', esc(c.cp)]]) +
    `<h3>${rs.length} recording${rs.length > 1 ? 's' : ''}</h3><ul class="mini">` +
    rs.map(s => `<li><a href="#song-${s.id}">${esc(s.a)}<small>${esc([s.t, s.d, s.m].filter(Boolean).join(' · '))}</small></a></li>`).join('') + '</ul>' +
    (c.lyrics ? `<h3>Lyrics</h3><div class="lyr">${esc(c.lyrics)}</div>` : '');
  return true;
}
let lastFocus = null;
function route() {
  const h = location.hash.slice(1), m = h.match(/^(song|comp)-(\d+)$/);
  const ok = m && (m[1] === 'song' ? showSong(m[2]) : showComp(m[2]));
  if (ok) {
    if ($('panel').hidden) lastFocus = document.activeElement;
    $('panel').hidden = false; $('panel').querySelector('.sheet').scrollTop = 0; $('close').focus();
    document.body.style.overflow = 'hidden';
  } else {
    $('panel').hidden = true; $('pbody').innerHTML = ''; document.body.style.overflow = '';
    if (lastFocus) { lastFocus.focus(); lastFocus = null; }
  }
}
function closePanel() { if (location.hash) history.pushState('', '', location.pathname + location.search); route(); }

function setView(v) {
  view = v;
  $('tab-rec').setAttribute('aria-selected', v === 'rec'); $('tab-comp').setAttribute('aria-selected', v === 'comp');
  $('sort').disabled = v !== 'rec';
  run();
}

// Restore the last search for this viewer, if any.
try {
  const st = JSON.parse(store && store.getItem('mbk-state') || 'null');
  if (st) {
    $('q').value = st.q || ''; $('deep').checked = !!st.deep; $('sort').value = st.sort || 't';
    Object.keys(F).forEach((id, i) => { if (st.f && st.f[i] && [...$(id).options].some(o => o.value === st.f[i])) $(id).value = st.f[i]; });
    view = st.view === 'comp' ? 'comp' : 'rec';
  }
} catch (e) {}

let timer;
$('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run(), 120); });
$('f').addEventListener('submit', e => { e.preventDefault(); run(); });
for (const id of [...Object.keys(F), 'deep', 'sort']) $(id).addEventListener('change', () => run());
$('tab-rec').addEventListener('click', () => setView('rec'));
$('tab-comp').addEventListener('click', () => setView('comp'));
$('more').addEventListener('click', () => { shown += 60; render(); });
$('clear').addEventListener('click', () => { $('q').value = ''; $('deep').checked = false; Object.keys(F).forEach(id => $(id).value = ''); run(); $('q').focus(); });
$('list').addEventListener('click', e => {
  if (e.target.closest('a')) return; // title opens details, YouTube link opens a new tab
  const t = e.target.closest('.tag');
  if (t) { $(t.dataset.f).value = t.dataset.v; run(); return; }
  const r = e.target.closest('.row');
  if (r && !getSelection().toString()) location.hash = r.dataset.go;
});
$('close').addEventListener('click', closePanel);
$('panel').addEventListener('click', e => {
  if (e.target === $('panel')) closePanel();
  const b = e.target.closest('#embed');
  if (b) $('player').innerHTML = `<iframe class="video" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.yt)}?autoplay=1" title="YouTube player" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
});
function setIntro(show) {
  document.querySelector('.top').classList.toggle('nointro', !show);
  $('introbtn').textContent = show ? 'Hide introduction' : 'Show introduction';
  $('introbtn').setAttribute('aria-expanded', show);
  try { store && store.setItem('mbk-intro', show ? '1' : '0'); } catch (e) {}
}
// Phones start with the introduction folded so search results stay near the top.
try {
  const pref = store && store.getItem('mbk-intro');
  if (pref === '0' || (pref === null && matchMedia('(max-width: 600px)').matches)) {
    document.querySelector('.top').classList.add('nointro');
    $('introbtn').textContent = 'Show introduction'; $('introbtn').setAttribute('aria-expanded', false);
  }
} catch (e) {}
$('introbtn').addEventListener('click', () => setIntro(document.querySelector('.top').classList.contains('nointro')));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('panel').hidden) closePanel(); });
window.addEventListener('hashchange', route);

$('meta').textContent = `${songs.length} recordings and ${comps.size} compositions. Data built from ${D.generated || 'the database dump'}.`;
setView(view);
route();
}
