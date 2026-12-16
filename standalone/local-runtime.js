/*
 * Local runtime for the standalone build of Shows I've Seen.
 *
 * The page was written for claude.ai, where `claude.use("db")` and
 * `claude.use("assets")` are provided by the host. This file provides the
 * same small surface using only this browser's own storage:
 *
 *   - documents (shows, upcoming)  -> localStorage, keys "sis-local:v1:<collection>"
 *   - cover images                 -> IndexedDB database "sis-local-covers"
 *
 * Nothing is sent anywhere. Data stays in this browser, on this device,
 * for this page's origin. Clearing site data deletes it.
 */
(function () {
  'use strict';
  var PREFIX = 'sis-local:v1:';
  var listeners = {};               // collection path -> [{next, err}]
  var storageOK = true;
  try { var k = PREFIX + '__probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); } catch (e) { storageOK = false; }

  function randId() {
    var a = 'abcdefghijklmnopqrstuvwxyz0123456789', s = '';
    var buf = new Uint8Array(20);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    for (var i = 0; i < buf.length; i++) s += a[buf[i] % a.length];
    return s;
  }
  function readAll(path) {
    var raw = localStorage.getItem(PREFIX + path);
    var obj = raw ? JSON.parse(raw) : {};
    return (obj && typeof obj === 'object') ? obj : {};
  }
  function writeAll(path, obj) {
    try { localStorage.setItem(PREFIX + path, JSON.stringify(obj)); }
    catch (e) { throw { code: 'quota_exceeded', message: 'Browser storage is full or blocked.' }; }
  }
  function snapshot(path) {
    var all = readAll(path);
    var ids = Object.keys(all).sort();
    var docs = ids.map(function (id) {
      var d = all[id];
      return { id: id, exists: true, data: function () { return JSON.parse(JSON.stringify(d)); },
               metadata: { fromCache: false, hasPendingWrites: false } };
    });
    return { docs: docs, size: docs.length, empty: docs.length === 0,
             metadata: { fromCache: false, hasPendingWrites: false },
             docChanges: function () { return []; } };
  }
  function emit(path) {
    (listeners[path] || []).forEach(function (l) {
      try { l.next(snapshot(path)); }
      catch (e) { if (l.err) l.err({ code: 'unavailable', message: String(e && e.message || e) }); }
    });
  }
  // keep several open tabs of the page in step
  window.addEventListener('storage', function (e) {
    if (e.key && e.key.indexOf(PREFIX) === 0) emit(e.key.slice(PREFIX.length));
  });

  function docRef(path, id) {
    return {
      id: id, path: path + '/' + id,
      get: function () { var d = readAll(path)[id];
        return Promise.resolve({ id: id, exists: !!d, data: function () { return d; },
                                 metadata: { fromCache: false, hasPendingWrites: false } }); },
      set: function (data) { return new Promise(function (res, rej) {
        try { var all = readAll(path); all[id] = JSON.parse(JSON.stringify(data)); writeAll(path, all); emit(path); res(); }
        catch (e) { rej(e.code ? e : { code: 'unavailable', message: String(e) }); } }); },
      update: function (data) { return new Promise(function (res, rej) {
        try { var all = readAll(path); if (!all[id]) throw { code: 'invalid_argument', message: 'No such document' };
              Object.assign(all[id], JSON.parse(JSON.stringify(data))); writeAll(path, all); emit(path); res(); }
        catch (e) { rej(e.code ? e : { code: 'unavailable', message: String(e) }); } }); },
      delete: function () { return new Promise(function (res, rej) {
        try { var all = readAll(path); delete all[id]; writeAll(path, all); emit(path); res(); }
        catch (e) { rej(e.code ? e : { code: 'unavailable', message: String(e) }); } }); }
    };
  }
  function collection(path) {
    return {
      path: path,
      doc: function (id) { return docRef(path, id || randId()); },
      add: function (data) { var r = docRef(path, randId()); return r.set(data).then(function () { return r; }); },
      onSnapshot: function (next, err) {
        var l = { next: next, err: err };
        (listeners[path] = listeners[path] || []).push(l);
        setTimeout(function () {
          if (!storageOK) { if (err) err({ code: 'unavailable', message: 'This browser is blocking local storage.' }); return; }
          try { readAll(path); next(snapshot(path)); }
          catch (e) { if (err) err({ code: 'unavailable', message: 'Browser storage could not be read.' }); }
        }, 0);
        return function () { listeners[path] = (listeners[path] || []).filter(function (x) { return x !== l; }); };
      }
    };
  }
  var db = Object.freeze({ collection: collection, doc: function (p) { var i = p.lastIndexOf('/'); return docRef(p.slice(0, i), p.slice(i + 1)); } });

  // ---- cover images in IndexedDB ----
  var idbP = null;
  function idb() {
    if (idbP) return idbP;
    idbP = new Promise(function (res, rej) {
      var r = indexedDB.open('sis-local-covers', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('covers'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return idbP;
  }
  function tx(mode, fn) {
    return idb().then(function (d) { return new Promise(function (res, rej) {
      var t = d.transaction('covers', mode), st = t.objectStore('covers'), out = fn(st);
      t.oncomplete = function () { res(out && out.result); }; t.onerror = function () { rej(t.error); };
    }); });
  }
  var urlCache = {};
  function coverURL(id) {
    if (urlCache[id]) return Promise.resolve(urlCache[id]);
    return tx('readonly', function (st) { return st.get(id); }).then(function (blob) {
      if (!blob) return null; urlCache[id] = URL.createObjectURL(blob); return urlCache[id];
    });
  }
  var assets = Object.freeze({
    upload: function (blob) { var id = randId();
      return tx('readwrite', function (st) { st.put(blob, id); }).then(function () {
        return { id: id, url: '/_blob/' + id, sizeBytes: blob.size, contentType: blob.type }; }); },
    delete: function (id) { if (urlCache[id]) { URL.revokeObjectURL(urlCache[id]); delete urlCache[id]; }
      return tx('readwrite', function (st) { st.delete(id); }); },
    list: function () { return tx('readonly', function (st) { return st.getAllKeys(); })
      .then(function (keys) { return { assets: (keys || []).map(function (k) { return { id: k, url: '/_blob/' + k }; }), usage: {} }; }); }
  });
  // The page points <img> at "/_blob/<id>" (the claude.ai address). Swap in the local image.
  function fix(img) {
    var src = img.getAttribute('src') || '';
    if (src.indexOf('/_blob/') !== 0 || img.dataset.localCover === src) return;
    var id = src.slice(7); img.dataset.localCover = src; img.removeAttribute('src');
    coverURL(id).then(function (u) { if (u && img.dataset.localCover === src) img.src = u; });
  }
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      if (m.type === 'attributes' && m.target.tagName === 'IMG') fix(m.target);
      (m.addedNodes || []).forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'IMG') fix(n);
        n.querySelectorAll && n.querySelectorAll('img[src^="/_blob/"]').forEach(fix);
      });
    });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });


  window.claude = Object.freeze({
    use: function (name) {
      if (name === 'db') return Promise.resolve(db);
      if (name === 'assets') return Promise.resolve(storageOK && window.indexedDB ? assets : null);
      return Promise.resolve(null);
    }
  });
})();
