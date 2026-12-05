import { useEffect, useRef } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';

// Forfait si le joueur quitte un duel en cours (fermeture d'onglet ou changement d'écran).
// - finishedRef : ref mise à true dès que la partie est terminée (plus de forfait possible).
// - forfeitScore : score enregistré pour l'abandon (le pire possible pour ce jeu).
//
// Le forfait du démontage est différé d'un tick : en développement, React.StrictMode
// démonte puis remonte aussitôt chaque effet, ce qui déclencherait un abandon immédiat.
export default function useDuelForfeit({ pendingDuel, uid, finishedRef, forfeitScore }) {
  const duelRef      = useRef(pendingDuel);
  const quitTimerRef = useRef(null);

  useEffect(() => { duelRef.current = pendingDuel; }, [pendingDuel]);

  useEffect(() => {
    async function forfeit() {
      const d = duelRef.current;
      if (!d || finishedRef.current) return;
      try {
        const snap = await getDoc(doc(db, 'duels', d.id));
        const data = snap.data();
        if (!data || data.status === 'finished' || data.abandoned) return;
        const myKey = d.challenger === uid ? 'challenger' : 'opponent';
        await updateDoc(doc(db, 'duels', d.id), {
          [`scores.${myKey}`]: forfeitScore,
          status:     'finished',
          finishedAt: Date.now(),
          abandoned:  uid,
        });
      } catch (err) {
        logFirestoreError('forfait du duel')(err);
      }
    }

    clearTimeout(quitTimerRef.current); // remontage StrictMode : on annule le forfait prévu
    window.addEventListener('beforeunload', forfeit);
    return () => {
      window.removeEventListener('beforeunload', forfeit);
      quitTimerRef.current = setTimeout(forfeit, 0);
    };
  }, [uid, finishedRef, forfeitScore]);
}
