/*
 * Firebase settings for the public site.
 *
 * None of this is secret. A Firebase web config only names the project;
 * what anyone may read or change is decided by firestore.rules, which
 * Firebase enforces on its servers.
 *
 * ownerUid: the Firebase account allowed to edit. Everyone else gets the
 * read-only view. It must match the uid in firestore.rules.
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
  ownerUid: ''
};
