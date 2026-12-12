import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getMessaging, isSupported } from 'firebase/messaging';
import { firebaseConfig } from './firebase-config.js';

export const firebaseReady = Boolean(firebaseConfig?.projectId && !String(firebaseConfig.projectId).startsWith('REPLACE_'));
let app;
let auth;
let db;
let functions;
let messaging;

if (firebaseReady) {
  app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  functions = getFunctions(app);
  isSupported().then((supported) => {
    if (supported) messaging = getMessaging(app);
  }).catch(() => {});
}

export { app, auth, db, functions, messaging };
