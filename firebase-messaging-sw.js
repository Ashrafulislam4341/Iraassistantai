importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
firebase.initializeApp({
  apiKey: "AIzaSyBm_EpD3SbCangSJcrpLc2NSjGKmyTL6ts",
  authDomain: "ira-ai-824e7.firebaseapp.com",
  databaseURL: "https://ira-ai-824e7-default-rtdb.firebaseio.com",
  projectId: "ira-ai-824e7",
  storageBucket: "ira-ai-824e7.firebasestorage.app",
  messagingSenderId: "32381518064",
  appId: "1:32381518064:web:0e80709fa236e5d6264235"
});
firebase.messaging(); // notification payload ব্রাউজার নিজেই দেখায়
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    for (const c of l) { if ('focus' in c) return c.focus(); }
    return clients.openWindow('/');
  }));
});
