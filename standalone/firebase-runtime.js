/*
 * Firebase runtime for the public site (shows.austin-napierski.com).
 *
 * The page was written for claude.ai, where `claude.use("db")` and
 * `claude.use("assets")` are provided by the host. This file provides the
 * same small surface on top of Firebase:
 *
 *   - documents (shows, upcoming) -> Cloud Firestore, same collection names
 *   - cover photos                -> static files in ./covers/<id>.jpg for
 *                                    covers copied from claude.ai, and
 *                                    Firestore collection "covers" for new
 *                                    uploads (ids start with "fs-")
 *   - sign-in                     -> Firebase Auth with Google
 *
 * Everyone can read the diary. Only the owner (SIS_FIREBASE.ownerEmailSha256) can
 * change it; firestore.rules enforces that on Firebase's side. Until the
 * owner is signed in, <html> carries the class "ro" and the page shows its
 * read-only view.
 */
(function () {
  'use strict';
  var CFG = window.SIS_FIREBASE || {};
  var root = document.documentElement;
  root.classList.add('ro');

  var app = firebase.initializeApp(CFG.config);
  var auth = firebase.auth();
  var fs = firebase.firestore();
  // tests only: http://localhost:<port>/?emulator talks to the local Firebase emulators
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]emulator\b/.test(location.search)) {
    auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true });
    fs.useEmulator('127.0.0.1', 8080);
  }

  var user = null, isOwner = false, firstAuth = true;
  var authReady = new Promise(function (resolve) {
    auth.onAuthStateChanged(function (u) {
      ownerCheck(u).then(function (own) {
        var wasOwner = isOwner;
        user = u; isOwner = own;
        root.classList.toggle('ro', !isOwner);
        drawAuth();
        if (firstAuth) { firstAuth = false; resolve(); return; }
        // the page sets up editing once at load, so start fresh when that changes
        if (wasOwner !== isOwner) location.reload();
      });
    });
  });
  // the owner is the account whose verified email hashes to ownerEmailSha256
  function ownerCheck(u) {
    if (!u || !u.email || !u.emailVerified || !CFG.ownerEmailSha256 || !window.crypto || !crypto.subtle) return Promise.resolve(false);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(u.email.toLowerCase())).then(function (buf) {
      var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      return hex === String(CFG.ownerEmailSha256).toLowerCase();
    }, function () { return false; });
  }

  // ---------- documents ----------
  function mapErr(e) {
    var code = e && e.code;
    if (code === 'permission-denied' || code === 'unauthenticated')
      return { code: 'invalid_argument', message: 'Only the owner can change this diary.' };
    return { code: code || 'unavailable', message: String(e && e.message || e) };
  }
  function wrapDoc(ref) {
    return {
      id: ref.id, path: ref.path,
      get: function () { return ref.get().catch(function (e) { throw mapErr(e); }); },
      set: function (d) { return ref.set(d).catch(function (e) { throw mapErr(e); }); },
      update: function (d) { return ref.update(d).catch(function (e) { throw mapErr(e); }); },
      delete: function () { return ref.delete().catch(function (e) { throw mapErr(e); }); }
    };
  }
  function collection(path) {
    var c = fs.collection(path);
    return {
      path: path,
      doc: function (id) { return wrapDoc(id ? c.doc(id) : c.doc()); },
      add: function (d) { return c.add(d).then(wrapDoc, function (e) { throw mapErr(e); }); },
      onSnapshot: function (next, err) {
        return c.onSnapshot(next, function (e) { if (err) err(mapErr(e)); });
      }
    };
  }
  var db = Object.freeze({ collection: collection });

  // ---------- cover photos ----------
  var covers = fs.collection('covers');
  var MAX_DOC = 700 * 1024;             // data URL size kept well under Firestore's 1 MiB limit
  function randId() {
    var a = 'abcdefghijklmnopqrstuvwxyz0123456789', s = '', b = new Uint8Array(20);
    crypto.getRandomValues(b);
    for (var i = 0; i < b.length; i++) s += a[b[i] % a.length];
    return 'fs-' + s;
  }
  function toDataURL(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(blob);
    });
  }
  // shrink until the photo fits in one Firestore document
  function shrink(blob) {
    return toDataURL(blob).then(function (url) {
      if (url.length <= MAX_DOC) return url;
      return createImageBitmap(blob).then(function (bmp) {
        var side = Math.max(bmp.width, bmp.height), tries = [[1000, .8], [800, .75], [640, .7], [480, .65]];
        function attempt(i) {
          var t = tries[i], sc = Math.min(1, t[0] / side), c = document.createElement('canvas');
          c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
          c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
          var u = c.toDataURL('image/jpeg', t[1]);
          if (u.length <= MAX_DOC || i === tries.length - 1) return u;
          return attempt(i + 1);
        }
        return attempt(0);
      });
    });
  }
  var assets = Object.freeze({
    upload: function (blob) {
      var id = randId();
      return shrink(blob).then(function (url) {
        return covers.doc(id).set({ data: url, at: Date.now() }).then(function () {
          cache[id] = url;
          return { id: id, url: '/_blob/' + id, sizeBytes: url.length, contentType: 'image/jpeg' };
        });
      }).catch(function (e) { throw e && e.code && e.code.indexOf('-') > 0 ? mapErr(e) : e; });
    },
    delete: function (id) {
      delete cache[id];
      // covers copied from claude.ai are files in the site, not documents
      if (id.indexOf('fs-') !== 0) return Promise.resolve();
      return covers.doc(id).delete().catch(function (e) { throw mapErr(e); });
    },
    list: function () {
      return covers.get().then(function (q) {
        return { assets: q.docs.map(function (d) { return { id: d.id, url: '/_blob/' + d.id }; }), usage: {} };
      });
    }
  });

  // The page points <img> at "/_blob/<id>" (the claude.ai address). Swap in the real image.
  var cache = {}, pending = {};
  function coverURL(id) {
    if (id.indexOf('fs-') !== 0) return Promise.resolve('./covers/' + id + '.jpg');
    if (cache[id]) return Promise.resolve(cache[id]);
    if (!pending[id]) pending[id] = covers.doc(id).get().then(function (d) {
      delete pending[id];
      var u = d.exists && d.data().data;
      if (typeof u === 'string' && u.indexOf('data:image/') === 0) cache[id] = u;
      return cache[id] || '';
    }, function () { delete pending[id]; return ''; });
    return pending[id];
  }
  function fix(img) {
    var src = img.getAttribute('src') || '';
    if (src.indexOf('/_blob/') !== 0 || img.dataset.sisCover === src) return;
    var id = src.slice(7); img.dataset.sisCover = src; img.removeAttribute('src');
    coverURL(id).then(function (u) { if (u && img.dataset.sisCover === src) img.src = u; });
  }
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      if (m.type === 'attributes' && m.target.tagName === 'IMG') fix(m.target);
      (m.addedNodes || []).forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'IMG') fix(n);
        if (n.querySelectorAll) n.querySelectorAll('img[src^="/_blob/"]').forEach(fix);
      });
    });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });

  // ---------- sign-in link ----------
  var bar = null;
  function drawAuth() {
    if (!document.body) { document.addEventListener('DOMContentLoaded', drawAuth, { once: true }); return; }
    if (!bar) {
      var st = document.createElement('style');
      st.textContent = '.sis-auth{max-width:1100px;margin:28px auto 36px;padding:0 20px;text-align:center;font-size:13px;color:var(--soft,#999)}' +
        '.sis-auth button{background:none;border:0;padding:4px 6px;font:inherit;color:inherit;text-decoration:underline;cursor:pointer}';
      document.head.appendChild(st);
      bar = document.createElement('footer'); bar.className = 'sis-auth';
      document.body.appendChild(bar);
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.dataset.act === 'in') {
          var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
          auth.signInWithPopup(p).catch(function (err) {
            if (err && err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request')
              msg('Sign-in did not work. Try again.');
          });
        } else if (b.dataset.act === 'out') auth.signOut();
      });
    }
    if (!user) bar.innerHTML = '<button data-act="in">Owner sign-in</button>';
    else if (isOwner) bar.innerHTML = 'Signed in. You can edit this diary. <button data-act="out">Sign out</button>';
    else bar.innerHTML = 'This account can’t edit this diary. <button data-act="out">Sign out</button>';
  }
  function msg(t) { if (bar) bar.textContent = t; setTimeout(drawAuth, 4000); }

  window.sisSite = Object.freeze({
    isOwner: function () { return isOwner; },
    user: function () { return user ? { uid: user.uid, email: user.email } : null; }
  });

  window.claude = Object.freeze({
    use: function (name) {
      // wait for the saved sign-in to load, so the page knows whether it may edit
      if (name === 'db') return authReady.then(function () { return db; });
      if (name === 'assets') return authReady.then(function () { return isOwner ? assets : null; });
      return Promise.resolve(null);
    }
  });
})();
