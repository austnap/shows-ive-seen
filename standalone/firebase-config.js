/*
 * Firebase settings for the public site.
 *
 * None of this is secret. A Firebase web config only names the project;
 * what anyone may read or change is decided by firestore.rules, which
 * Firebase enforces on its servers.
 *
 * ownerEmailSha256: SHA-256 (lowercase hex) of the owner's Google email,
 * lowercased. That account gets the editing view; everyone else gets the
 * read-only view. It must match the hash in firestore.rules. The hash keeps
 * the address itself out of this public repo.
 */
window.SIS_FIREBASE = {
  config: {
    apiKey: 'AIzaSyAaRyr7olD4QOkXGQCiYExvlnOaj3QuZlU',
    authDomain: 'shows-ive-seen.firebaseapp.com',
    projectId: 'shows-ive-seen',
    storageBucket: 'shows-ive-seen.firebasestorage.app',
    messagingSenderId: '321052503641',
    appId: '1:321052503641:web:116ac6f1f98196ea8f0b48'
  },
  ownerEmailSha256: '9af434de8ecf7a30fb81aa1b5d44c24e200ee57a3b4038f8fd23c3adeb1b208e'
};
