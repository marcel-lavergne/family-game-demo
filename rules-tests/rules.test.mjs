// Tests des règles Firestore contre l'émulateur local (jamais contre le vrai projet :
// l'identifiant demo-family-game, préfixé par « demo- », est refusé par les serveurs Firebase).
// Lancement depuis ce dossier : npm test
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  assertFails, assertSucceeds, initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp, addDoc, collection, deleteDoc, doc, getDoc, getDocs, query,
  serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';

// Les uid Firebase sont alphanumériques ; ceux-ci respectent l'ordre alice < bob < carol.
const ALICE = 'alice';
const BOB   = 'bob';
const CAROL = 'carol';
const ALICE_BOB_CHAT = 'alice_bob';

let env;

const db = (uid) => env.authenticatedContext(uid).firestore();
const expiresAt = () => Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);

function message(from, text = 'Salut !', type = 'text') {
  return { from, pseudo: from, text, type, date: Date.now(), expiresAt: expiresAt() };
}

function memoryScore(uid) {
  return {
    uid, pseudo: uid, jeu: 'memory', niveau: 'Facile', moves: 12, time: 40, score: 3200,
    date: Date.now(), expiresAt: expiresAt(),
  };
}

function newDuel(challenger, opponent) {
  return {
    challenger, opponent,
    participants: [challenger, opponent],
    challengerPseudo: challenger, opponentPseudo: opponent,
    game: 'memory', level: 'Facile', mode: 'realtime', status: 'pending',
    scores: { challenger: null, opponent: null },
    date: Date.now(), expiresAt: expiresAt(),
  };
}

async function seedDuel(id, data) {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'duels', id), data));
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-family-game',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const uid of [ALICE, BOB, CAROL]) {
      await setDoc(doc(ctx.firestore(), 'joueurs', uid), {
        pseudo: uid, photo: null, createdAt: Timestamp.now(), expiresAt: expiresAt(),
      });
    }
  });
});

after(async () => {
  await env.cleanup();
});

describe('accès sans connexion', () => {
  it('refuse toute lecture', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, 'joueurs', ALICE)));
    await assertFails(getDocs(collection(anon, 'scores')));
  });
});

describe('joueurs', () => {
  it('autorise la création de son propre profil, comme Login.jsx', async () => {
    await assertSucceeds(setDoc(doc(db('dave'), 'joueurs', 'dave'), {
      pseudo: 'Dave', photo: null, createdAt: serverTimestamp(), expiresAt: expiresAt(),
    }));
  });

  it("refuse d'écrire le profil d'un autre", async () => {
    await assertFails(updateDoc(doc(db(ALICE), 'joueurs', BOB), { pseudo: 'Pirate' }));
  });

  it('autorise un avatar de la liste, refuse une autre image', async () => {
    await assertSucceeds(updateDoc(doc(db(ALICE), 'joueurs', ALICE), { photo: '/demo-photos/kiwi-1.jpg' }));
    await assertFails(updateDoc(doc(db(ALICE), 'joueurs', ALICE), { photo: 'https://exemple.com/x.jpg' }));
    await assertFails(updateDoc(doc(db(ALICE), 'joueurs', ALICE), { photo: '/demo-photos/kiwi-2.jpg' }));
  });

  it('refuse un pseudo trop court ou trop long', async () => {
    await assertFails(updateDoc(doc(db(ALICE), 'joueurs', ALICE), { pseudo: 'A' }));
    await assertFails(updateDoc(doc(db(ALICE), 'joueurs', ALICE), { pseudo: 'x'.repeat(21) }));
  });

  it('refuse un expiresAt qui ne serait pas un timestamp', async () => {
    await assertFails(setDoc(doc(db('dave'), 'joueurs', 'dave'), {
      pseudo: 'Dave', photo: null, createdAt: serverTimestamp(), expiresAt: Date.now() + 1000,
    }));
  });
});

describe('presence', () => {
  it('autorise les écritures faites par App.js', async () => {
    const ref = doc(db(ALICE), 'presence', ALICE);
    await assertSucceeds(setDoc(ref, { online: true, lastActive: Date.now(), lastSeen: Date.now(), expiresAt: expiresAt() }));
    await assertSucceeds(setDoc(ref, { online: true, lastSeen: Date.now() }, { merge: true }));
    await assertSucceeds(setDoc(ref, { online: false, lastSeen: Date.now() }, { merge: true }));
  });

  it("refuse d'écrire la présence d'un autre ou un champ inconnu", async () => {
    await assertFails(setDoc(doc(db(ALICE), 'presence', BOB), { online: true, lastSeen: Date.now(), expiresAt: expiresAt() }));
    await assertFails(setDoc(doc(db(ALICE), 'presence', ALICE), { online: true, lastSeen: Date.now(), expiresAt: expiresAt(), admin: true }));
  });
});

describe('scores', () => {
  it('autorise un score Memory, Puzzle et Blind Test à son nom', async () => {
    await assertSucceeds(addDoc(collection(db(ALICE), 'scores'), memoryScore(ALICE)));
    await assertSucceeds(addDoc(collection(db(ALICE), 'scores'), {
      uid: ALICE, pseudo: ALICE, jeu: 'puzzle', niveau: 'Normal', time: 95, score: 95,
      date: Date.now(), expiresAt: expiresAt(),
    }));
    await assertSucceeds(addDoc(collection(db(ALICE), 'scores_blindtest'), {
      uid: ALICE, pseudo: ALICE, score: 7400, errors: 3, correct: 9, date: Date.now(), expiresAt: expiresAt(),
    }));
  });

  it("refuse d'enregistrer le score d'un autre", async () => {
    await assertFails(addDoc(collection(db(ALICE), 'scores'), memoryScore(BOB)));
  });

  it('refuse un score hors bornes ou une date ancienne', async () => {
    await assertFails(addDoc(collection(db(ALICE), 'scores'), { ...memoryScore(ALICE), score: 9999999 }));
    await assertFails(addDoc(collection(db(ALICE), 'scores'), { ...memoryScore(ALICE), date: Date.now() - 3600 * 1000 }));
    await assertFails(addDoc(collection(db(ALICE), 'scores_blindtest'), {
      uid: ALICE, pseudo: ALICE, score: 12000, errors: 3, correct: 9, date: Date.now(), expiresAt: expiresAt(),
    }));
  });

  it('refuse toute modification ou suppression', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'scores', 's1'), memoryScore(ALICE)));
    await assertFails(updateDoc(doc(db(ALICE), 'scores', 's1'), { score: 99999 }));
    await assertFails(deleteDoc(doc(db(ALICE), 'scores', 's1')));
  });
});

describe('duels', () => {
  it('autorise la création par le challenger, comme Chat.jsx', async () => {
    await assertSucceeds(addDoc(collection(db(ALICE), 'duels'), newDuel(ALICE, BOB)));
  });

  it('refuse un duel créé au nom de quelqu’un d’autre ou avec des scores déjà remplis', async () => {
    await assertFails(addDoc(collection(db(ALICE), 'duels'), newDuel(BOB, CAROL)));
    await assertFails(addDoc(collection(db(ALICE), 'duels'), { ...newDuel(ALICE, BOB), scores: { challenger: 5000, opponent: null } }));
    await assertFails(addDoc(collection(db(ALICE), 'duels'), { ...newDuel(ALICE, BOB), game: 'echecs' }));
  });

  it('autorise la requête filtrée sur participants, refuse la requête non filtrée', async () => {
    await seedDuel('d1', newDuel(ALICE, BOB));
    await assertSucceeds(getDocs(query(collection(db(ALICE), 'duels'), where('participants', 'array-contains', ALICE))));
    await assertFails(getDocs(collection(db(ALICE), 'duels')));
  });

  it("refuse de lire un duel dont on n'est pas participant", async () => {
    await seedDuel('d1', newDuel(ALICE, BOB));
    await assertFails(getDoc(doc(db(CAROL), 'duels', 'd1')));
    await assertFails(getDocs(query(collection(db(CAROL), 'duels'), where('participants', 'array-contains', ALICE))));
  });

  it("déroule un duel complet : acceptation, spectateur, scores, fin", async () => {
    await seedDuel('d1', newDuel(ALICE, BOB));
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd1'), { status: 'accepted', acceptedAt: Date.now() }));
    await assertSucceeds(updateDoc(doc(db(BOB), 'duels', 'd1'), { status: 'accepted', acceptedAt: Date.now() }));
    await assertSucceeds(updateDoc(doc(db(ALICE), 'duels', 'd1'), {
      'spectator.challenger': { boardCards: [], matchedPairs: 0, totalPairs: 8, cols: 4, score: 0, moves: 0, time: 0, finished: false },
    }));
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd1'), { 'spectator.opponent': { score: 0 } }));
    await assertSucceeds(updateDoc(doc(db(ALICE), 'duels', 'd1'), { 'scores.challenger': 3000 }));
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd1'), { status: 'finished', finishedAt: Date.now() }));
    await assertSucceeds(updateDoc(doc(db(BOB), 'duels', 'd1'), { 'scores.opponent': 2500 }));
    await assertSucceeds(updateDoc(doc(db(BOB), 'duels', 'd1'), { status: 'finished', finishedAt: Date.now() }));
  });

  it("refuse d'écrire le score de l'adversaire ou de réécrire le sien", async () => {
    await seedDuel('d1', { ...newDuel(ALICE, BOB), status: 'accepted' });
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd1'), { 'scores.opponent': 0 }));
    await assertSucceeds(updateDoc(doc(db(ALICE), 'duels', 'd1'), { 'scores.challenger': 100 }));
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd1'), { 'scores.challenger': 99999 }));
  });

  it("autorise l'abandon à son nom, comme useDuelForfeit.js", async () => {
    await seedDuel('d1', { ...newDuel(ALICE, BOB), status: 'accepted' });
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd1'), { status: 'finished', finishedAt: Date.now(), abandoned: BOB }));
    await assertSucceeds(updateDoc(doc(db(ALICE), 'duels', 'd1'), {
      'scores.challenger': 0, status: 'finished', finishedAt: Date.now(), abandoned: ALICE,
    }));
  });

  it("autorise l'annulation par statut refused, comme DuelPendingModal.jsx et DuelList.jsx", async () => {
    await seedDuel('d1', newDuel(ALICE, BOB));
    await assertSucceeds(updateDoc(doc(db(ALICE), 'duels', 'd1'), { status: 'refused' }));
    await assertSucceeds(addDoc(collection(db(ALICE), 'chats', ALICE_BOB_CHAT, 'messages'), message(ALICE, '❌ annulé', 'system')));
    await assertFails(updateDoc(doc(db(BOB), 'duels', 'd1'), { status: 'accepted', acceptedAt: Date.now() }));

    await seedDuel('d2', { ...newDuel(ALICE, BOB), mode: 'async', status: 'accepted' });
    await assertSucceeds(updateDoc(doc(db(BOB), 'duels', 'd2'), { status: 'refused' }));

    await seedDuel('d3', { ...newDuel(ALICE, BOB), mode: 'async', status: 'pending', scores: { challenger: 3000, opponent: null } });
    await assertFails(updateDoc(doc(db(CAROL), 'duels', 'd3'), { status: 'refused' }));
    await assertSucceeds(updateDoc(doc(db(ALICE), 'duels', 'd3'), { status: 'refused' }));

    await seedDuel('d4', { ...newDuel(ALICE, BOB), status: 'finished', scores: { challenger: 1, opponent: 2 } });
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd4'), { status: 'refused' }));
    await assertFails(deleteDoc(doc(db(ALICE), 'duels', 'd4')));
  });

  it('refuse de modifier un champ fixe du duel', async () => {
    await seedDuel('d1', newDuel(ALICE, BOB));
    await assertFails(updateDoc(doc(db(ALICE), 'duels', 'd1'), { participants: [ALICE, CAROL] }));
    await assertFails(updateDoc(doc(db(BOB), 'duels', 'd1'), { level: 'Expert' }));
  });
});

describe('messages', () => {
  it('autorise un message privé et global de 500 caractères, accents compris', async () => {
    await assertSucceeds(addDoc(collection(db(ALICE), 'chats', ALICE_BOB_CHAT, 'messages'), message(ALICE, 'a'.repeat(500))));
    await assertSucceeds(addDoc(collection(db(ALICE), 'chats', 'global', 'messages'), message(ALICE, 'é'.repeat(500))));
    await assertSucceeds(getDocs(collection(db(BOB), 'chats', ALICE_BOB_CHAT, 'messages')));
  });

  it('refuse un message de 501 caractères', async () => {
    await assertFails(addDoc(collection(db(ALICE), 'chats', ALICE_BOB_CHAT, 'messages'), message(ALICE, 'a'.repeat(501))));
    await assertFails(addDoc(collection(db(ALICE), 'chats', 'global', 'messages'), message(ALICE, 'a'.repeat(501))));
  });

  it("refuse de lire ou d'écrire une conversation dont on ne fait pas partie", async () => {
    await assertFails(getDocs(collection(db(CAROL), 'chats', ALICE_BOB_CHAT, 'messages')));
    await assertFails(addDoc(collection(db(CAROL), 'chats', ALICE_BOB_CHAT, 'messages'), message(CAROL)));
    await assertFails(addDoc(collection(db(ALICE), 'chats', 'bob_alice', 'messages'), message(ALICE)));
  });

  it("refuse un message signé par quelqu'un d'autre ou d'un type inconnu", async () => {
    await assertFails(addDoc(collection(db(ALICE), 'chats', ALICE_BOB_CHAT, 'messages'), message(BOB)));
    await assertFails(addDoc(collection(db(ALICE), 'chats', ALICE_BOB_CHAT, 'messages'), message(ALICE, 'x', 'admin')));
    await assertFails(addDoc(collection(db(ALICE), 'chats', 'global', 'messages'), message(ALICE, 'x', 'system')));
  });

  it('autorise les messages de duel et de fin de duel en privé', async () => {
    await assertSucceeds(addDoc(collection(db(ALICE), 'chats', ALICE_BOB_CHAT, 'messages'), message(ALICE, '⚔️ défi', 'duel')));
    await assertSucceeds(addDoc(collection(db(BOB), 'chats', ALICE_BOB_CHAT, 'messages'), message(BOB, '🏁 fin', 'duel_result')));
  });
});
