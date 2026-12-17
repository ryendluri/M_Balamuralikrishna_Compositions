{
'use strict';
// Owner-only editor. Reads docs/edits.js from GitHub, changes it, and commits it back with the
// owner's personal access token. app.js applies edits.js on top of data.js for every visitor.
const here = location.hostname.endsWith('.github.io') && location.pathname.split('/')[1];
const OWNER = here ? location.hostname.split('.')[0] : 'ryendluri';
const REPO = here || 'balamurali.org';
const BRANCH = 'main', FILE = 'docs/edits.js', API = 'https://api.github.com';
const NEW_ID = 900000; // ids of recordings and compositions added here start above this, clear of database ids

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const same = (x, y) => JSON.stringify(x ?? '') === JSON.stringify(y ?? '');
const YT = /(?:v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/;
const BLANK = {t: '', c: null, r: '', tl: '', ty: '', a: '', cp: '', d: '', acc: [], m: 'Video', yt: '', u: '', de: '', ly: ''};
const FIELDS = Object.keys(BLANK);
document.querySelectorAll('.repo').forEach(e => e.textContent = OWNER + '/' + REPO);

const D = window.MBK_DATA || {songs: [], compositions: []};
const baseSong = new Map(D.songs.map(s => [s.id, s]));
const baseComp = new Map(D.compositions.map(c => [c.id, c]));
let E = {songs: {}, compositions: {}, hidden: []};
let token = null, cur = null; // cur: id being edited, or 'new'

// ---------- GitHub ----------
const store = k => { try { return localStorage.getItem(k) || sessionStorage.getItem(k); } catch (e) { return null; } };
async function gh(path, opts = {}) {
  const r = await fetch(API + path, Object.assign({}, opts, {headers: {
    Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28',
    ...(opts.body ? {'Content-Type': 'application/json'} : {})}}));
  const body = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) { const e = new Error((body && body.message) || r.statusText); e.status = r.status; throw e; }
  return body;
}
const b64 = s => { const b = new TextEncoder().encode(s); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
function parseEdits(text) {
  const i = text.indexOf('{', text.indexOf('MBK_EDITS='));
  const e = JSON.parse(text.slice(i, text.lastIndexOf('}') + 1));
  return {songs: e.songs || {}, compositions: e.compositions || {}, hidden: e.hidden || []};
}
const showEdits = e => '// Changes made on edit.html. app.js applies them on top of data.js, so they survive a rebuild from a new database dump.\n' +
  'window.MBK_EDITS=' + JSON.stringify(e, null, 1) + ';\n';
async function fetchEdits() {
  try {
    const f = await gh(`/repos/${OWNER}/${REPO}/contents/${FILE}?ref=${BRANCH}&t=${Date.now()}`);
    return {e: parseEdits(unb64(f.content)), sha: f.sha};
  } catch (err) { if (err.status === 404) return {e: {songs: {}, compositions: {}, hidden: []}, sha: undefined}; throw err; }
}
// Re-read the latest file, apply the change, commit. Retries once if the file changed meanwhile.
async function commit(message, change) {
  for (let i = 0; ; i++) {
    const {e, sha} = await fetchEdits();
    const result = change(e);
    try {
      const r = await gh(`/repos/${OWNER}/${REPO}/contents/${FILE}`, {method: 'PUT',
        body: JSON.stringify({message, content: b64(showEdits(e)), sha, branch: BRANCH})});
      E = e; return {result, url: r.commit && r.commit.html_url};
    } catch (err) { if (i || ![409, 422].includes(err.status)) throw err; }
  }
}
function explain(err) {
  if (err.status === 401) return 'GitHub did not accept the token. It may have expired: make a new one and sign in again.';
  if (err.status === 403 || err.status === 404) return `The token cannot write to ${OWNER}/${REPO}. Check it has “Contents: Read and write” on this repository.`;
  return 'Could not reach GitHub: ' + err.message;
}

// ---------- data helpers ----------
const song = id => Object.assign({}, BLANK, baseSong.get(id), E.songs[id]);
const comp = id => Object.assign({id, title: '', lyrics: ''}, baseComp.get(id), E.compositions[id]);
const allSongIds = () => [...new Set([...baseSong.keys(), ...Object.keys(E.songs).map(Number)])].filter(id => baseSong.has(id) || (E.songs[id] && E.songs[id].t));
const allCompIds = () => [...new Set([...baseComp.keys(), ...Object.keys(E.compositions).map(Number)])];
const isEdited = id => !!E.songs[id] || E.hidden.includes(id) || (song(id).c != null && !!E.compositions[song(id).c]);
const nextId = o => Math.max(NEW_ID, ...Object.keys(o).map(Number).filter(n => n > NEW_ID)) + 1;

function fillLists() {
  const ids = allSongIds();
  for (const k of ['a', 'cp', 'r', 'tl', 'ty']) {
    const vals = [...new Set(ids.map(id => song(id)[k]).filter(Boolean))].sort((x, y) => x.localeCompare(y));
    $('l-' + k).innerHTML = vals.map(v => `<option value="${esc(v)}">`).join('');
  }
  const cs = allCompIds().map(comp).sort((x, y) => x.title.localeCompare(y.title));
  $('c').innerHTML = '<option value="">(none)</option><option value="new">+ New composition…</option>' +
    cs.map(c => `<option value="${c.id}">${esc(c.title.slice(0, 80))}</option>`).join('');
}
function renderList() {
  const terms = fold($('q').value).split(/\s+/).filter(Boolean), only = $('onlyedited').checked;
  const rows = allSongIds().map(id => [id, song(id)])
    .filter(([id, s]) => (!only || isEdited(id)) && terms.every(t => fold([s.t, s.r, s.tl, s.a, s.cp, s.d, id].join(' ')).includes(t)))
    .sort((x, y) => x[1].t.localeCompare(y[1].t, undefined, {sensitivity: 'base'}) || x[1].d.localeCompare(y[1].d));
  $('list').innerHTML = rows.slice(0, 200).map(([id, s]) => `<li data-id="${id}" class="${id === cur ? 'on' : ''}">${esc(s.t)}` +
    (E.hidden.includes(id) ? '<span class="tag">hidden</span>' : !baseSong.has(id) ? '<span class="tag">added</span>' : isEdited(id) ? '<span class="tag">edited</span>' : '') +
    `<small>${esc([s.a, s.r, s.d].filter(Boolean).join(' · '))}</small></li>`).join('') +
    (rows.length > 200 ? `<li class="mute">${rows.length - 200} more. Type more words to narrow.</li>` : '') +
    (rows.length ? '' : '<li class="mute">Nothing matches.</li>');
}

// ---------- form ----------
function openForm(id) {
  cur = id;
  const s = id === 'new' ? Object.assign({}, BLANK) : song(id);
  for (const k of ['t', 'a', 'cp', 'r', 'tl', 'ty', 'd', 'u', 'm', 'ly', 'de']) $(k).value = s[k] ?? '';
  $('acc').value = (s.acc || []).map(([i, n]) => (i ? i + ': ' : '') + n.join(', ')).join('\n');
  $('c').value = s.c == null ? '' : String(s.c);
  if ($('c').value !== String(s.c ?? '')) $('c').value = '';
  showComp();
  const base = baseSong.get(id);
  $('ftitle').textContent = id === 'new' ? 'Add a new recording' : 'Edit recording';
  $('fnote').textContent = id === 'new' ? '' : base ? `Recording ${id}, from the database.${E.songs[id] ? ' Highlighted fields were changed here.' : ''}` : `Recording ${id}, added here.`;
  $('undo').hidden = id === 'new' || !E.songs[id];
  $('undo').textContent = base ? 'Undo my changes' : 'Delete this recording';
  $('hide').hidden = id === 'new' || !base;
  $('hide').textContent = E.hidden.includes(id) ? 'Show on site again' : 'Hide from site';
  $('view').hidden = id === 'new' || E.hidden.includes(id);
  $('view').href = `./#song-${id}`;
  for (const k of FIELDS) { const el = $(k === 'acc' ? 'acc' : k); if (el) el.classList.toggle('changed', !!(base && E.songs[id] && k in E.songs[id])); }
  $('msg').textContent = ''; $('msg').className = 'msg';
  $('form').hidden = false; renderList(); $('t').focus();
}
function showComp() {
  const v = $('c').value;
  $('compbox').hidden = !v;
  const c = v && v !== 'new' ? comp(+v) : {title: v === 'new' ? $('t').value : '', lyrics: ''};
  $('ct').value = c.title; $('cl').value = c.lyrics;
}
function readForm() {
  const s = {};
  for (const k of ['t', 'a', 'cp', 'r', 'tl', 'ty', 'd', 'u', 'm', 'ly', 'de']) s[k] = $(k).value.trim();
  if (s.u && !/^https?:\/\//i.test(s.u)) s.u = 'https://' + s.u;
  const g = YT.exec(s.u); s.yt = g && /youtu/i.test(s.u) ? g[1] : '';
  s.acc = $('acc').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^([^:]+):(.*)$/), names = (m ? m[2] : l).split(',').map(n => n.trim()).filter(Boolean);
    return [m ? m[1].trim() : 'Accompanist', names];
  }).filter(a => a[1].length);
  return s;
}
function say(text, ok) { $('msg').textContent = text; $('msg').className = 'msg ' + (ok ? 'ok' : 'bad'); }
function busy(b) { for (const id of ['save', 'cancel', 'undo', 'hide', 'new']) $(id).disabled = b; }

$('form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const s = readForm(), cv = $('c').value, ct = $('ct').value.trim(), cl = $('cl').value.trim();
  if (!s.t) return say('Please give a title.');
  if (s.d && !/^\d{4}(-\d\d(-\d\d)?)?$/.test(s.d)) return say('Please write the date as YYYY-MM-DD, or YYYY, or leave it empty.');
  if (cv && !ct) return say('Please give the composition a title, or choose (none).');
  const id = cur;
  busy(true); say('Saving…', true);
  try {
    const {result, url} = await commit(`${id === 'new' ? 'Add' : 'Edit'} recording: ${s.t}`, e => {
      let c = cv ? +cv : null;
      if (cv === 'new') { c = nextId(e.compositions); e.compositions[c] = {title: ct, lyrics: cl}; }
      else if (c != null) {
        const b = baseComp.get(c), p = Object.assign({}, e.compositions[c]);
        for (const [k, v] of [['title', ct], ['lyrics', cl]]) { if (b && same(b[k], v)) delete p[k]; else p[k] = v; }
        if (Object.keys(p).length) e.compositions[c] = p; else delete e.compositions[c];
      }
      s.c = c;
      const sid = id === 'new' ? nextId(e.songs) : id, b = baseSong.get(sid);
      if (!b) { e.songs[sid] = s; return sid; }
      const p = {};
      for (const k of FIELDS) if (!same(b[k], s[k])) p[k] = s[k];
      if (Object.keys(p).length) e.songs[sid] = p; else delete e.songs[sid];
      return sid;
    });
    fillLists(); openForm(result);
    say('Saved. The public site will show it in a few minutes.', true);
    if (url) $('msg').insertAdjacentHTML('beforeend', ` <a href="${esc(url)}" target="_blank" rel="noopener">See the change on GitHub</a>`);
  } catch (err) { say(explain(err)); }
  busy(false);
});
$('undo').addEventListener('click', async () => {
  const id = cur, added = !baseSong.has(id);
  if (!confirm(added ? 'Delete this recording you added?' : 'Throw away your changes and go back to the database version?')) return;
  busy(true); say('Saving…', true);
  try {
    await commit(`${added ? 'Delete added' : 'Undo edits to'} recording: ${song(id).t}`, e => { delete e.songs[id]; e.hidden = e.hidden.filter(h => h !== id); });
    fillLists();
    if (added) { $('form').hidden = true; cur = null; renderList(); } else { openForm(id); say('Back to the database version. The site updates in a few minutes.', true); }
  } catch (err) { say(explain(err)); }
  busy(false);
});
$('hide').addEventListener('click', async () => {
  const id = cur, hiding = !E.hidden.includes(id);
  busy(true); say('Saving…', true);
  try {
    await commit(`${hiding ? 'Hide' : 'Show again'} recording: ${song(id).t}`, e => {
      e.hidden = e.hidden.filter(h => h !== id); if (hiding) e.hidden.push(id);
    });
    openForm(id); say(hiding ? 'Hidden. It disappears from the site in a few minutes.' : 'It will show on the site again in a few minutes.', true);
  } catch (err) { say(explain(err)); }
  busy(false);
});
$('c').addEventListener('change', showComp);
$('cancel').addEventListener('click', () => { $('form').hidden = true; cur = null; renderList(); });
$('new').addEventListener('click', () => openForm('new'));
$('list').addEventListener('click', ev => { const li = ev.target.closest('li[data-id]'); if (li) openForm(+li.dataset.id); });
$('q').addEventListener('input', renderList);
$('onlyedited').addEventListener('change', renderList);

// ---------- sign in ----------
async function start() {
  try {
    E = (await fetchEdits()).e;
    const u = await gh('/user').catch(() => null);
    $('who').textContent = `Signed in${u && u.login ? ' as ' + u.login : ''}. ${allSongIds().length} recordings, ${Object.keys(E.songs).length} changed here.`;
    $('signin').hidden = true; $('app').hidden = false;
    fillLists(); renderList();
    return true;
  } catch (err) {
    $('signin').hidden = false; $('app').hidden = true;
    $('tokmsg').textContent = explain(err); $('tokmsg').className = 'msg bad';
    return false;
  }
}
$('tokform').addEventListener('submit', async ev => {
  ev.preventDefault();
  token = $('tok').value.trim();
  $('tokmsg').textContent = 'Checking…'; $('tokmsg').className = 'msg';
  if (await start()) {
    try { ($('remember').checked ? localStorage : sessionStorage).setItem('mbk-token', token); } catch (e) {}
    $('tok').value = '';
  }
});
$('signout').addEventListener('click', () => {
  try { localStorage.removeItem('mbk-token'); sessionStorage.removeItem('mbk-token'); } catch (e) {}
  token = null; $('app').hidden = true; $('signin').hidden = false; $('tokmsg').textContent = '';
});
token = store('mbk-token');
if (token) start(); else $('signin').hidden = false;
}
