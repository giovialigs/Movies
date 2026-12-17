'use strict';

/* ===== Depolama ===== */
const LS_ITEMS = 'arsiv.items.v1';
const LS_KEY = 'arsiv.omdbKey';
const OMDB = 'https://www.omdbapi.com/';

let items = load();
const ui = { type: 'all', status: 'all', sort: 'added', text: '' };

function load() {
  try { return JSON.parse(localStorage.getItem(LS_ITEMS)) || []; }
  catch { return []; }
}
function save() { localStorage.setItem(LS_ITEMS, JSON.stringify(items)); }
function apiKey() { return (localStorage.getItem(LS_KEY) || '').trim(); }
const LS_TMDB = 'arsiv.tmdbKey';
function tmdbKey() { return (localStorage.getItem(LS_TMDB) || '').trim(); }

/* ===== Yardımcılar ===== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const na = v => (!v || v === 'N/A') ? '' : v;
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Aramada Türkçe harf ve aksan farklarını yok say: "kirmizi" → "Kırmızı", "amelie" → "Amélie"
const fold = s => String(s ?? '').toLocaleLowerCase('tr')
  .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .normalize('NFD').replace(/[̀-ͯ]/g, '');
const fmtRating = v => (Math.round(v * 10) / 10).toLocaleString('tr-TR');
const fmtDate = s => /^\d{4}-\d\d-\d\d$/.test(s)
  ? new Date(s + 'T12:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : s;

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ===== OMDb (IMDb verisi) ===== */
async function omdb(params) {
  const key = apiKey();
  if (!key) { openSettings(); throw new Error('Önce Ayarlar\'dan OMDb API anahtarını gir.'); }
  const url = OMDB + '?' + new URLSearchParams({ apikey: key, ...params });
  let res;
  try { res = await fetch(url); }
  catch { throw new Error('İnternet bağlantısı yok gibi görünüyor.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || /invalid api key/i.test(data.Error || '')) throw new Error('API anahtarı geçersiz veya henüz etkinleştirilmemiş.');
  if (/limit/i.test(data.Error || '')) throw new Error('Günlük sorgu limiti doldu.');
  if (data.Response === 'False') throw new Error(data.Error === 'Movie not found!' ? 'Bulunamadı.' : (data.Error || 'Bulunamadı.'));
  return data;
}

function searchTitles(q, type, year) {
  const p = { s: q };
  if (type) p.type = type;
  if (year) p.y = year;
  return omdb(p).then(d => d.Search || []);
}

function fetchDetail(imdbID) {
  return omdb({ i: imdbID, plot: 'full' }).then(toItem).then(withTurkish);
}

function fetchByTitle(title, year) {
  const p = { t: title, plot: 'full' };
  if (year) p.y = year;
  return omdb(p).then(toItem).then(withTurkish);
}

/* ===== TMDB (Türkçe konu ve ad) ===== */
async function tmdbGet(path, params = {}, key = tmdbKey()) {
  const url = new URL('https://api.themoviedb.org/3/' + path);
  url.search = new URLSearchParams({ language: 'tr-TR', ...params });
  const opts = {};
  // Kısa anahtar = v3 "API Key", uzun anahtar = v4 "Read Access Token"
  if (key.length > 40) opts.headers = { Authorization: 'Bearer ' + key };
  else url.searchParams.set('api_key', key);
  let res;
  try { res = await fetch(url, opts); }
  catch { throw new Error('İnternet bağlantısı yok gibi görünüyor.'); }
  if (res.status === 401) throw new Error('TMDB anahtarı geçersiz.');
  if (!res.ok) throw new Error('TMDB yanıt vermedi.');
  return res.json();
}

async function tmdbFind(imdbID, key = tmdbKey()) {
  const d = await tmdbGet(`find/${encodeURIComponent(imdbID)}`, { external_source: 'imdb_id' }, key);
  const mv = (d.movie_results || [])[0], tv = (d.tv_results || [])[0];
  const r = mv || tv;
  return r ? { plotTr: (r.overview || '').trim(), titleTr: (r.title || r.name || '').trim(),
    tmdbId: (mv ? 'movie/' : 'tv/') + r.id } : {};
}

/* TMDB araması: yarım kelimeyle ve Türkçe adla da bulur */
async function tmdbSearch(q, type, year) {
  let path = 'search/multi';
  const p = { query: q, include_adult: 'false' };
  if (type === 'movie') { path = 'search/movie'; if (year) p.year = year; }
  if (type === 'series') { path = 'search/tv'; if (year) p.first_air_date_year = year; }
  const d = await tmdbGet(path, p);
  return (d.results || [])
    .map(r => ({ ...r, media_type: r.media_type || (type === 'series' ? 'tv' : 'movie') }))
    .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
    .map(r => {
      const isTv = r.media_type === 'tv';
      return {
        tmdbId: `${r.media_type}/${r.id}`,
        title: (isTv ? r.name : r.title) || '',
        original: (isTv ? r.original_name : r.original_title) || '',
        year: ((isTv ? r.first_air_date : r.release_date) || '').slice(0, 4),
        type: isTv ? 'series' : 'movie',
        poster: r.poster_path ? 'https://image.tmdb.org/t/p/w154' + r.poster_path : '',
      };
    })
    .filter(r => !year || type || r.year === String(year));
}

async function imdbIdFromTmdb(tmdbId) {
  const d = await tmdbGet(`${tmdbId}/external_ids`);
  if (!d.imdb_id) throw new Error('Bu yapımın IMDb kaydı yok, eklenemiyor.');
  return d.imdb_id;
}

// Türkçe bilgi alınamazsa İngilizce veriyle devam edilir
async function withTurkish(item) {
  if (!tmdbKey()) return item;
  try { return { ...item, ...(await tmdbFind(item.id)) }; }
  catch { return item; }
}

function toItem(d) {
  const ratings = {};
  for (const r of d.Ratings || []) {
    if (/Rotten/i.test(r.Source)) ratings.rt = r.Value;
    if (/Metacritic/i.test(r.Source)) ratings.mc = r.Value;
  }
  return {
    id: d.imdbID,
    title: d.Title,
    year: na(d.Year),
    type: d.Type === 'series' ? 'series' : 'movie',
    poster: na(d.Poster),
    plot: na(d.Plot),
    genre: na(d.Genre),
    runtime: na(d.Runtime),
    director: na(d.Director),
    writer: na(d.Writer),
    actors: na(d.Actors),
    country: na(d.Country),
    language: na(d.Language),
    awards: na(d.Awards),
    seasons: na(d.totalSeasons),
    rated: na(d.Rated),
    imdbRating: na(d.imdbRating),
    imdbVotes: na(d.imdbVotes),
    rt: ratings.rt || '',
    mc: ratings.mc || (na(d.Metascore) ? d.Metascore + '/100' : ''),
    fetchedAt: Date.now(),
  };
}

/* Sunucudan gelen veriyi kişisel alanları koruyarak birleştir */
function upsert(data) {
  const i = items.findIndex(x => x.id === data.id);
  if (i >= 0) {
    const old = items[i];
    const { watched, myRating, note, addedAt, watchedAt, source } = old;
    items[i] = { ...data, watched, myRating, note, addedAt, watchedAt, source,
      titleTr: data.titleTr || old.titleTr || '', plotTr: data.plotTr || old.plotTr || '' };
  } else {
    items.unshift({ ...data, watched: false, myRating: 0, note: '', addedAt: Date.now() });
  }
  save();
  return i < 0;
}

/* ===== Liste ===== */
function filtered() {
  const t = fold(ui.text);
  let list = items.filter(x =>
    (ui.type === 'all' || x.type === ui.type) &&
    (ui.status === 'all' || (ui.status === 'watched') === !!x.watched) &&
    (!t || [x.title, x.titleTr, x.genre, x.director, x.actors, x.year, x.note]
      .some(v => fold(v).includes(t))));
  const by = {
    added: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    imdb: (a, b) => (num(b.imdbRating) ?? -1) - (num(a.imdbRating) ?? -1),
    mine: (a, b) => (b.myRating || 0) - (a.myRating || 0),
    title: (a, b) => a.title.localeCompare(b.title, 'tr'),
    year: (a, b) => (parseInt(b.year) || 0) - (parseInt(a.year) || 0),
  }[ui.sort];
  return list.sort(by);
}

function posterHtml(x, cls = 'poster') {
  return x.poster
    ? `<img class="${cls}" src="${esc(x.poster)}" alt="${esc(x.title)}" loading="lazy" referrerpolicy="no-referrer">`
    : `<div class="${cls} none">${esc(x.title)}</div>`;
}

// Yüklenemeyen afişlerin yerine başlığı göster
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName !== 'IMG' || !img.classList.contains('poster')) return;
  const ph = document.createElement('div');
  ph.className = 'poster none';
  ph.textContent = img.alt;
  img.replaceWith(ph);
}, true);

function render() {
  const list = filtered();
  $('#grid').innerHTML = list.map(x => `
    <div class="card" data-id="${esc(x.id)}">
      ${posterHtml(x)}
      ${x.imdbRating ? `<span class="badge">★ ${esc(x.imdbRating)}</span>` : ''}
      ${x.myRating ? `<span class="badge mine">${fmtRating(x.myRating)}</span>` : ''}
      ${x.watched ? '<span class="seen">✓</span>' : ''}
      <div class="t">${esc(x.title)}</div>
      ${x.titleTr && x.titleTr !== x.title ? `<div class="m tr">${esc(x.titleTr)}</div>` : ''}
      <div class="m">${esc(x.year)} · ${x.type === 'series' ? 'Dizi' : 'Film'}</div>
    </div>`).join('');

  $('#empty').hidden = items.length > 0;
  const films = items.filter(x => x.type === 'movie').length;
  const watched = items.filter(x => x.watched).length;
  const pending = items.filter(x => x.pending).length;
  $('#stats').textContent = items.length
    ? `${items.length} kayıt · ${films} film · ${items.length - films} dizi · ${watched} izlendi` +
      (list.length !== items.length ? ` — ${list.length} gösteriliyor` : '') +
      (pending ? ` · ⟳ ${pending} kaydın IMDb bilgisi ${sync.stopped ? 'bekliyor — ' + sync.stopped : 'alınıyor…'}` : '')
    : '';
}

/* ===== Aktarılan kayıtların IMDb bilgilerini arka planda tamamla ===== */
const sync = { running: false, stopped: '' };

async function syncPending() {
  if (sync.running || !apiKey() || !navigator.onLine) return;
  sync.running = true; sync.stopped = '';
  let n = 0;
  try {
    for (;;) {
      const x = items.find(i => i.pending);
      if (!x) break;
      try {
        if (x.id.startsWith('emdb-')) {
          // IMDb numarası olmayan kayıt: ad ve yılla ara
          const r = (await searchTitles(x.title, '', x.year)).find(s => s.Type === 'movie' || s.Type === 'series');
          if (!r) throw new Error('Bulunamadı.');
          const data = await fetchDetail(r.imdbID);
          items = items.filter(i => i !== x);
          if (!items.some(i => i.id === data.id)) {
            items.push({ ...data, watched: x.watched, myRating: x.myRating, note: x.note,
              addedAt: x.addedAt, watchedAt: x.watchedAt, source: x.source });
          }
          save();
        } else {
          upsert(await fetchDetail(x.id));
        }
      } catch (err) {
        if (/anahtar|limit|İnternet/i.test(err.message)) {
          sync.stopped = /limit/i.test(err.message) ? 'günlük sınır doldu, yarın devam eder' : err.message;
          break;
        }
        // Bulunamayan kayıt EMDB'deki bilgileriyle kalır
        x.pending = false; x.failed = true; save();
      }
      if (++n % 8 === 0) render();
      await sleep(150);
    }
  } finally {
    sync.running = false;
    render();
  }
}

window.addEventListener('online', syncPending);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncPending(); });

/* ===== Ekleme ===== */
function clearSearch() {
  $('#q').value = '';
  $('#q-year').value = '';
  $('#results').innerHTML = '';
}

function openAdd() {
  clearSearch();
  $('#dlg-add').showModal();
  if (!apiKey()) toast('Önce Ayarlar\'dan API anahtarını gir.');
  setTimeout(() => $('#q').focus(), 100);
}

$('#add-mode').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#add-mode button').forEach(x => x.classList.toggle('active', x === b));
  $$('.add-pane').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.mode; });
});

$('#form-search').addEventListener('submit', async e => {
  e.preventDefault();
  const box = $('#results');
  box.innerHTML = '<div class="spinner">Aranıyor…</div>';
  const q = $('#q').value.trim(), type = $('#q-type').value, year = $('#q-year').value;
  try {
    if (!apiKey()) throw new Error('Önce Ayarlar\'dan OMDb API anahtarını gir.');
    if (tmdbKey()) {
      const res = await tmdbSearch(q, type, year);
      if (!res.length) { box.innerHTML = '<div class="spinner">Sonuç yok.</div>'; return; }
      box.innerHTML = res.map(r => {
        const have = items.find(x => x.tmdbId === r.tmdbId);
        const sub = r.original && r.original !== r.title ? `<small class="orig">${esc(r.original)}</small>` : '';
        return `<button type="button" class="result ${have ? 'added' : ''}" ${have ? `data-id="${esc(have.id)}"` : ''} data-tmdb="${esc(r.tmdbId)}">
          ${r.poster ? `<img src="${esc(r.poster)}" alt="" loading="lazy">` : '<div class="ph"></div>'}
          <div class="info"><b>${esc(r.title)}</b>${sub}<small>${esc(r.year || '?')} · ${r.type === 'series' ? 'Dizi' : 'Film'}</small></div>
          <span class="add">${have ? 'Ekli' : '+'}</span>
        </button>`;
      }).join('');
      return;
    }
    const res = await searchTitles(q, type, year);
    const shown = res.filter(r => r.Type === 'movie' || r.Type === 'series');
    if (!shown.length) { box.innerHTML = '<div class="spinner">Sonuç yok.</div>'; return; }
    box.innerHTML = shown.map(r => {
      const have = items.some(x => x.id === r.imdbID);
      return `<button type="button" class="result ${have ? 'added' : ''}" data-id="${esc(r.imdbID)}">
        ${na(r.Poster) ? `<img src="${esc(r.Poster)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<div class="ph"></div>'}
        <div class="info"><b>${esc(r.Title)}</b><small>${esc(r.Year)} · ${r.Type === 'series' ? 'Dizi' : 'Film'}</small></div>
        <span class="add">${have ? 'Ekli' : '+'}</span>
      </button>`;
    }).join('');
  } catch (err) {
    box.innerHTML = `<div class="spinner">${esc(err.message)}</div>`;
  }
});

$('#results').addEventListener('click', async e => {
  const b = e.target.closest('.result'); if (!b || b.disabled) return;
  if (b.classList.contains('added')) { $('#dlg-add').close(); openDetail(b.dataset.id); return; }
  b.disabled = true;
  b.querySelector('.add').textContent = '…';
  try {
    const id = b.dataset.id || await imdbIdFromTmdb(b.dataset.tmdb);
    if (items.some(x => x.id === id)) {
      // Zaten arşivde: detayını aç
      clearSearch(); $('#dlg-add').close(); openDetail(id); return;
    }
    const it = await fetchDetail(id);
    upsert(it);
    // Ana sayfaya dön; bir sonraki arama boş başlasın
    clearSearch();
    $('#dlg-add').close();
    ui.text = ''; $('#filter-text').value = '';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(`“${it.title}” arşive eklendi`);
    return;
  } catch (err) {
    b.querySelector('.add').textContent = '+';
    toast(err.message);
  } finally { b.disabled = false; }
});

$('#form-bulk').addEventListener('submit', async e => {
  e.preventDefault();
  const lines = $('#bulk-text').value.split('\n').map(s => s.trim()).filter(Boolean);
  if (!lines.length) return;
  const log = $('#bulk-log');
  const btn = e.submitter || $('#form-bulk button');
  btn.disabled = true; log.innerHTML = '';
  let ok = 0;
  for (const line of lines) {
    const m = line.match(/^(.*?)[\s,]*\(?((?:18|19|20)\d{2})\)?\s*$/);
    const title = m ? m[1].trim() : line;
    const year = m ? m[2] : '';
    const row = document.createElement('div');
    row.textContent = `${line} …`;
    log.appendChild(row);
    try {
      let it;
      try { it = await fetchByTitle(title, year); }
      catch (err) {
        // Tam eşleşme yoksa aramadaki ilk sonucu dene
        if (!/Bulunamadı/.test(err.message)) throw err;
        const r = (await searchTitles(title, '', year)).find(x => x.Type === 'movie' || x.Type === 'series');
        if (!r) throw err;
        it = await fetchDetail(r.imdbID);
      }
      const isNew = upsert(it);
      row.className = 'ok';
      row.textContent = `✓ ${line} → ${it.title} (${it.year})${isNew ? '' : ' — zaten vardı, güncellendi'}`;
      ok++;
    } catch (err) {
      row.className = 'err';
      row.textContent = `✕ ${line} — ${err.message}`;
      if (/anahtar|limit/i.test(err.message)) break;
    }
    await sleep(120);
  }
  render();
  btn.disabled = false;
  toast(`${ok} / ${lines.length} başlık eklendi`);
});

/* ===== Detay ===== */
let currentId = null;

function openDetail(id) {
  currentId = id;
  renderDetail();
  $('#dlg-detail').showModal();
  $('#dlg-detail').scrollTop = 0;
}

function renderDetail() {
  const x = items.find(i => i.id === currentId);
  if (!x) { $('#dlg-detail').close(); return; }
  const kv = (k, v) => v ? `<div class="kv"><span>${k}:</span> ${esc(v)}</div>` : '';
  const meta = [x.year, x.runtime, x.rated, x.type === 'series' ? (x.seasons ? `Dizi · ${x.seasons} sezon` : 'Dizi') : 'Film']
    .filter(Boolean).map(esc).join(' · ');
  $('#detail-body').innerHTML = `
    <div class="d-top">
      ${posterHtml(x)}
      <div>
        <h2>${esc(x.title)}</h2>
        ${x.titleTr && x.titleTr !== x.title ? `<div class="d-tr">${esc(x.titleTr)}</div>` : ''}
        <div class="d-meta">${meta}</div>
        <div class="d-genres">${(x.genre || '').split(',').filter(Boolean).map(g => `<span>${esc(g.trim())}</span>`).join('')}</div>
      </div>
    </div>

    <div class="ratings">
      <div class="rating imdb"><b>${esc(x.imdbRating || '–')}</b><small>IMDb${x.imdbVotes ? ' · ' + esc(x.imdbVotes) + ' oy' : ''}</small></div>
      <div class="rating"><b>${esc(x.rt || '–')}</b><small>Rotten Tomatoes</small></div>
      <div class="rating"><b>${esc(x.mc || '–')}</b><small>Metacritic</small></div>
    </div>

    <div class="my-label"><b>Benim puanım</b><span id="my-val">${x.myRating ? fmtRating(x.myRating) + '/10' : 'Puanlanmadı'}</span></div>
    <div class="stars" id="stars">
      ${Array.from({ length: 10 }, (_, i) => `<button data-v="${i + 1}" class="${i < Math.round(x.myRating) ? 'on' : ''}" aria-label="${i + 1}">★</button>`).join('')}
    </div>

    <label class="toggle">İzledim${x.watchedAt ? ` <small class="when">${esc(fmtDate(x.watchedAt))}</small>` : ''}<input type="checkbox" id="chk-watched" ${x.watched ? 'checked' : ''}></label>
    ${x.pending ? '<p class="hint">⟳ IMDb bilgileri arka planda alınıyor…</p>' : ''}

    ${x.plotTr
      ? `<p class="plot">${esc(x.plotTr)}</p>
         ${x.plot ? `<details class="plot-en"><summary>İngilizce konu</summary><p>${esc(x.plot)}</p></details>` : ''}`
      : `<p class="plot">${esc(x.plot || 'Konu bilgisi yok.')}</p>`}
    ${kv('Yönetmen', x.director)}
    ${kv('Senaryo', x.writer)}
    ${kv('Oyuncular', x.actors)}
    ${kv('Ülke', x.country)}
    ${kv('Dil', x.language)}
    ${kv('Ödüller', x.awards)}

    <label class="field" style="display:block;margin-top:14px">
      <span>Notum</span>
      <textarea id="note" rows="3" placeholder="Kendi notların…">${esc(x.note)}</textarea>
    </label>

    <div class="actions">
      <a class="btn" href="https://www.imdb.com/title/${encodeURIComponent(x.id)}/" target="_blank" rel="noopener">IMDb'de aç</a>
      <button class="btn" id="btn-refresh">Güncelle</button>
      <button class="btn danger" id="btn-delete">Sil</button>
    </div>`;
}

$('#detail-body').addEventListener('click', async e => {
  const x = items.find(i => i.id === currentId); if (!x) return;
  if (e.target.closest('.d-top img.poster') && x.poster) { openPoster(x.poster); return; }
  const star = e.target.closest('#stars button');
  if (star) {
    const v = +star.dataset.v;
    x.myRating = x.myRating === v ? 0 : v; // aynı yıldıza tekrar dokununca sıfırla
    if (x.myRating) x.watched = true;      // puan verilen izlenmiş sayılır
    save(); render(); renderDetail();
    return;
  }
  if (e.target.id === 'btn-delete') {
    if (confirm(`“${x.title}” arşivden silinsin mi?`)) {
      items = items.filter(i => i.id !== x.id);
      save(); render(); $('#dlg-detail').close();
    }
  }
  if (e.target.id === 'btn-refresh') {
    e.target.disabled = true; e.target.textContent = '…';
    try { upsert(await fetchDetail(x.id)); render(); renderDetail(); toast('IMDb verileri güncellendi'); }
    catch (err) { toast(err.message); e.target.disabled = false; e.target.textContent = 'Güncelle'; }
  }
});

$('#detail-body').addEventListener('change', e => {
  const x = items.find(i => i.id === currentId); if (!x) return;
  if (e.target.id === 'chk-watched') { x.watched = e.target.checked; save(); render(); }
});
$('#detail-body').addEventListener('input', e => {
  const x = items.find(i => i.id === currentId); if (!x) return;
  if (e.target.id === 'note') { x.note = e.target.value; save(); }
});

/* ===== Tam ekran afiş ===== */
function openPoster(src) {
  const img = $('#poster-full-img');
  // IMDb afişleri küçük gelir (SX300); büyük sürümünü iste, olmazsa küçüğe dön
  const big = src.replace(/\._V1_.*?\.(jpg|png)$/i, '._V1_SX1200.$1');
  img.onerror = () => { img.onerror = null; img.src = src; };
  img.src = big;
  $('#dlg-poster').showModal();
}
// Ekranın herhangi bir yerine dokununca kapanır
$('#dlg-poster').addEventListener('click', () => $('#dlg-poster').close());

/* ===== Ayarlar ===== */
function openSettings() {
  $('#api-key').value = apiKey();
  $('#tmdb-key').value = tmdbKey();
  $('#settings-msg').textContent = '';
  if (!$('#dlg-settings').open) $('#dlg-settings').showModal();
}

$('#btn-save-key').addEventListener('click', async () => {
  const key = $('#api-key').value.trim();
  const tkey = $('#tmdb-key').value.trim();
  localStorage.setItem(LS_KEY, key);
  localStorage.setItem(LS_TMDB, tkey);
  const msg = $('#settings-msg');
  if (!key) { msg.textContent = 'OMDb anahtarı boş — arama yapılamaz.'; return; }
  msg.textContent = 'Anahtarlar deneniyor…';
  const lines = [];
  try { await omdb({ i: 'tt0111161' }); lines.push('✓ OMDb anahtarı çalışıyor.'); }
  catch (err) { lines.push('✕ OMDb: ' + err.message); }
  if (tkey) {
    try { await tmdbFind('tt0111161', tkey); lines.push('✓ TMDB anahtarı çalışıyor (Türkçe konu açık).'); }
    catch (err) { lines.push('✕ TMDB: ' + err.message); }
  }
  msg.textContent = lines.join(' ');
  if (!lines.some(l => l.startsWith('✕'))) { toast('Kaydedildi'); syncPending(); }
});

$('#btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `film-arsivim-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

$('#file-import').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data)) throw new Error();
    let added = 0;
    for (const d of data) {
      if (!d || !d.id || !d.title) continue;
      const i = items.findIndex(x => x.id === d.id);
      if (i >= 0) items[i] = { ...items[i], ...d }; else { items.push(d); added++; }
    }
    save(); render();
    $('#settings-msg').textContent = `✓ ${added} yeni kayıt içe aktarıldı.`;
  } catch { $('#settings-msg').textContent = '✕ Dosya okunamadı (geçerli bir yedek değil).'; }
  e.target.value = '';
});

$('#file-emdb').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const msg = $('#emdb-msg');
  msg.textContent = `“${f.name}” okunuyor…`;
  try {
    if (typeof EMDB === 'undefined') throw new Error('emdb.js yüklenemedi — GitHub\'a emdb.js dosyasını da yüklediğinden emin ol.');
    const incoming = EMDB.toItems(EMDB.parseCsv(await f.text()));
    if (!incoming.length) throw new Error('Dosyada film bulunamadı. EMDB\'den CSV olarak dışa aktarılmış dosyayı seç.');
    let added = 0, merged = 0;
    for (const it of incoming) {
      const old = items.find(x => x.id === it.id);
      if (!old) { items.push(it); added++; continue; }
      // Zaten arşivdeyse sadece boş kişisel alanları doldur
      if (!old.myRating && it.myRating) old.myRating = it.myRating;
      if (!old.watched && it.watched) old.watched = true;
      if (!old.watchedAt && it.watchedAt) old.watchedAt = it.watchedAt;
      merged++;
    }
    save();
    const text = `✓ ${added} yeni kayıt eklendi` + (merged ? `, ${merged} kayıt zaten vardı` : '') + '.';
    msg.textContent = text;
    // Ana sayfaya dön ve sonucu göster
    $('#dlg-settings').close();
    ui.type = 'all'; ui.status = 'all'; ui.text = ''; ui.sort = 'added';
    $('#filter-text').value = ''; $('#filter-status').value = 'all'; $('#sort').value = 'added';
    $$('#type-chips .chip').forEach(x => x.classList.toggle('active', x.dataset.type === 'all'));
    render();
    window.scrollTo({ top: 0 });
    alert(text + '\n\nAfiş ve konular şimdi arka planda IMDb\'den alınıyor. İlerlemeyi üstteki satırda görebilirsin; bitene kadar uygulamayı açık tut.');
    syncPending();
  } catch (err) {
    msg.textContent = '✕ ' + (err.message || 'Dosya okunamadı.');
    alert('Aktarma yapılamadı:\n' + (err.message || 'Dosya okunamadı. EMDB\'den CSV olarak dışa aktarılmış dosyayı seç.'));
  }
  e.target.value = '';
});

$('#btn-refresh-all').addEventListener('click', async e => {
  const btn = e.target, msg = $('#settings-msg');
  if (!items.length) { msg.textContent = 'Arşiv boş.'; return; }
  btn.disabled = true;
  let n = 0;
  for (const x of [...items]) {
    msg.textContent = `Güncelleniyor ${++n}/${items.length}: ${x.title}`;
    try { upsert(await fetchDetail(x.id)); }
    catch (err) { if (/anahtar|limit/i.test(err.message)) { msg.textContent = '✕ ' + err.message; break; } }
    await sleep(120);
  }
  render();
  btn.disabled = false;
  if (!msg.textContent.startsWith('✕')) msg.textContent = '✓ Tüm kayıtlar güncellendi.';
});

/* ===== Genel olaylar ===== */
$('#btn-add').addEventListener('click', openAdd);
$('#btn-settings').addEventListener('click', openSettings);
$('#grid').addEventListener('click', e => {
  const c = e.target.closest('.card'); if (c) openDetail(c.dataset.id);
});
$('#type-chips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  ui.type = b.dataset.type;
  $$('#type-chips .chip').forEach(x => x.classList.toggle('active', x === b));
  render();
});
$('#filter-status').addEventListener('change', e => { ui.status = e.target.value; render(); });
$('#sort').addEventListener('change', e => { ui.sort = e.target.value; render(); });
$('#filter-text').addEventListener('input', e => { ui.text = e.target.value.trim(); render(); });

// Kapat düğmeleri ve arka plana dokununca kapanma
$$('dialog').forEach(d => {
  d.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) d.close();
    else if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
    }
  });
});

render();
if (!apiKey()) setTimeout(openSettings, 400);
else syncPending();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
