import { initializeApp } from "firebase/app";
import { initializeAuth, browserSessionPersistence } from "firebase/auth";
import { initializeFirestore, Timestamp } from "firebase/firestore";

// Valeurs lues depuis .env.local (voir .env.example). Ce ne sont pas des secrets :
// elles finissent dans le JavaScript publié. La sécurité repose sur les règles Firestore.
const firebaseConfig = {
  apiKey:            process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain:        process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId:         process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket:     process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId:             process.env.REACT_APP_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

// Session par onglet : chaque onglet a son propre compte anonyme,
// ce qui permet de jouer contre soi-même avec un 2e onglet.
export const auth = initializeAuth(app, {
  persistence: browserSessionPersistence,
});

// Gestion d'erreur commune pour les lectures, écoutes et écritures Firestore :
// un refus de permission est journalisé sans faire planter l'appli.
// Usage : onSnapshot(ref, onNext, logFirestoreError('contexte'))
//         setDoc(...).catch(logFirestoreError('contexte'))
export function logFirestoreError(context) {
  return (err) => console.warn(`[Firestore] ${context} :`, err?.code || err);
}

// Durée de vie des données de démo, lue par une politique TTL Firestore si elle est activée
// (plan Blaze requis). Doit être un Timestamp, pas un nombre, pour que la TTL la reconnaisse.
const DEMO_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export function demoExpiresAt() {
  return Timestamp.fromMillis(Date.now() + DEMO_TTL_MS);
}
