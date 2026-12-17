/* EMDB (Eric's Movie DataBase) CSV dışa aktarımını arşiv kayıtlarına çevirir.
   Tarayıcıda window.EMDB olarak, Node'da require() ile kullanılabilir. */
(function (root) {
  'use strict';

  // Tırnaklı alanları, satır içi satır sonlarını ve farklı ayraçları destekleyen CSV okuyucu
  function parseCsv(text) {
    text = text.replace(/^﻿/, '');
    const first = text.slice(0, text.search(/\r?\n|$/));
    const delim = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = [];
    let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"' && field === '') q = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(v => v !== '')) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some(v => v !== '')) rows.push(row);
    if (!rows.length) return [];
    const head = rows[0].map(h => h.trim());
    return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
  }

  // Sütun adları (EMDB'nin Türkçe ve İngilizce arayüzü)
  const COLS = {
    no: ['Numara', 'Number', 'No'],
    title: ['İsim', 'Isim', 'Title', 'Name'],
    year: ['Yıl', 'Yil', 'Year'],
    country: ['Ülke', 'Country'],
    genre: ['Türü', 'Tür', 'Genre', 'Genres'],
    imdbRating: ['IMDb Puanı', 'IMDb Rating'],
    seen: ['İzlendi', 'Seen', 'Watched'],
    myRating: ['Kullanıcı Puanı', 'User Rating', 'My Rating'],
    actors: ['Oyuncular', 'Actors', 'Cast'],
    tmdb: ['TheMovieDb Kimliği', 'TheMovieDb ID', 'TMDb ID'],
    rt: ['TomatoMeter Puanı', 'TomatoMeter'],
    imdb: ['IMDb Kimliği', 'IMDb ID', 'IMDb'],
    runtime: ['Süre', 'Runtime', 'Length'],
    director: ['Yönetmen', 'Director'],
  };
  const pick = (r, key) => { for (const k of COLS[key]) if (r[k] !== undefined) return r[k]; return ''; };

  const MONTHS = { ocak: 1, şubat: 2, subat: 2, mart: 3, nisan: 4, mayıs: 5, mayis: 5, haziran: 6, temmuz: 7,
    ağustos: 8, agustos: 8, eylül: 9, eylul: 9, ekim: 10, kasım: 11, kasim: 11, aralık: 12, aralik: 12,
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9,
    october: 10, november: 11, december: 12 };

  // "31 Mart 2019" → "2019-03-31"; tanınmazsa metni olduğu gibi döner
  function parseDate(s) {
    const m = String(s).trim().match(/^(\d{1,2})\s+(\S+)\s+(\d{4})$/);
    if (!m) return s.trim();
    const mon = MONTHS[m[2].toLocaleLowerCase('tr')];
    return mon ? `${m[3]}-${String(mon).padStart(2, '0')}-${m[1].padStart(2, '0')}` : s.trim();
  }

  function imdbId(v) {
    v = String(v).trim();
    const m = v.match(/tt\d+/i);
    if (m) return m[0].toLowerCase();
    if (/^\d+$/.test(v)) return 'tt' + v.padStart(7, '0');
    return '';
  }

  function toItems(rows, now = Date.now()) {
    const out = new Map();
    rows.forEach((r, idx) => {
      // IMDb bilgileri gelince ad IMDb'deki hâliyle, Türkçe ad TMDB'den güncellenir
      const title = pick(r, 'title');
      if (!title) return;
      const seenRaw = pick(r, 'seen');
      const my = parseFloat(pick(r, 'myRating').replace(',', '.')) || 0;
      const no = parseInt(pick(r, 'no')) || (rows.length - idx);
      const id = imdbId(pick(r, 'imdb')) || 'emdb-' + no;
      const runtime = pick(r, 'runtime');
      const it = {
        id, title, titleTr: '',
        year: pick(r, 'year'),
        type: /^tv\//i.test(pick(r, 'tmdb')) ? 'series' : 'movie',
        poster: '', plot: '',
        genre: pick(r, 'genre'),
        runtime: /^\d+$/.test(runtime) ? runtime + ' min' : runtime,
        director: pick(r, 'director'),
        actors: pick(r, 'actors'),
        country: pick(r, 'country'),
        imdbRating: pick(r, 'imdbRating'),
        rt: pick(r, 'rt'),
        mc: '',
        myRating: my,
        watched: !!seenRaw || my > 0,
        watchedAt: seenRaw ? parseDate(seenRaw) : '',
        note: '',
        addedAt: now - 1e6 + no,   // EMDB'deki sırayı korur (büyük numara = yeni)
        pending: true,             // IMDb bilgileri arka planda tamamlanacak
        source: 'emdb',
      };
      const prev = out.get(id);
      // Aynı film iki kez kayıtlıysa daha çok bilgisi olanı tut
      if (!prev || (it.myRating > prev.myRating) || (!prev.watchedAt && it.watchedAt)) out.set(id, it);
    });
    return [...out.values()];
  }

  const api = { parseCsv, toItems, parseDate, imdbId };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EMDB = api;
})(this);
