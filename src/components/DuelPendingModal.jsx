import React, { useEffect, useState } from 'react';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import { privateChatId, sendChatMessage } from '../chatMessages';

function DuelPendingModal({ duel, player, onChatOpen, onAccepted, onCancelled }) {
  const [elapsed,  setElapsed]  = useState(0);
  const [refused,  setRefused]  = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'duels', duel.id), (snap) => {
      const data = snap.data();
      if (!data) return;
      if (data.status === 'accepted') onAccepted({ id: snap.id, ...data });
      if (data.status === 'refused')  setRefused(true); // reste ouvert pour que le joueur voie le refus
    }, logFirestoreError('duel en attente'));
    return () => unsub();
  }, [duel.id, onAccepted]);

  useEffect(() => {
    if (refused) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [refused]);

  async function handleCancel() {
    try {
      await updateDoc(doc(db, 'duels', duel.id), { status: 'refused' });
      await sendChatMessage(
        privateChatId(player.uid, duel.opponent),
        player,
        `❌ ${player.pseudo} a annulé sa demande de duel.`,
        'system'
      );
    } catch (err) {
      logFirestoreError('duel : annulation')(err);
    }
    onCancelled('cancelled');
  }

  function formatTime(s) {
    return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
  }

  const gameLabel = duel.game === 'memory' ? '🃏 Memory' : duel.game === 'puzzle' ? '🧩 Puzzle' : '📸 Blind Test';

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.85)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 20,
    }}>
      <div style={{
        background: 'linear-gradient(160deg, #1a1a2e, #16213e)',
        border: `1px solid ${refused ? 'rgba(231,76,60,0.4)' : 'rgba(255,255,255,0.1)'}`,
        borderRadius: 24, padding: '36px 28px',
        width: '100%', maxWidth: 360,
        textAlign: 'center', color: 'white',
        boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
      }}>

        {refused ? (
          <>
            <div style={{ fontSize: 48, marginBottom: 12 }}>😤</div>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.3rem', fontWeight: 800 }}>Défi refusé</h2>
            <p style={{ margin: '0 0 24px', color: '#aaa', fontSize: 14 }}>
              <strong style={{ color: 'white' }}>{duel.opponentPseudo}</strong> a refusé ton défi.
            </p>
            <button
              onClick={() => onCancelled('refused')}
              style={{
                width: '100%', padding: '12px',
                background: 'linear-gradient(135deg, #e74c3c, #c0392b)',
                border: 'none', borderRadius: 12,
                color: 'white', fontSize: 14, fontWeight: 700, cursor: 'pointer',
              }}
            >
              OK
            </button>
          </>
        ) : (
          <>
            <div style={{ fontSize: 48, marginBottom: 12 }}>⚔️</div>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.3rem', fontWeight: 800 }}>Défi envoyé !</h2>
            <p style={{ margin: '0 0 16px', color: '#aaa', fontSize: 14 }}>
              En attente que <strong style={{ color: 'white' }}>{duel.opponentPseudo}</strong> accepte...
            </p>

            <div style={{
              background: 'rgba(255,255,255,0.06)',
              borderRadius: 12, padding: '10px 16px',
              marginBottom: 20, fontSize: 13, color: '#ccc',
            }}>
              {gameLabel}{duel.game !== 'blindtest' ? ` — ${duel.level}` : ''}
              <div style={{ fontSize: 11, color: '#888', marginTop: 4 }}>
                Attente : {formatTime(elapsed)}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 24 }}>
              {[0, 1, 2].map(i => (
                <span key={i} style={{
                  width: 8, height: 8, borderRadius: '50%',
                  background: '#11998e', display: 'inline-block',
                  animation: `dotPulse 1.2s ease ${i * 0.2}s infinite`,
                }} />
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <button
                onClick={onChatOpen}
                style={{
                  width: 56, height: 56, borderRadius: '50%',
                  background: 'linear-gradient(135deg, #11998e, #1a1a2e)',
                  border: 'none', cursor: 'pointer',
                  boxShadow: '0 4px 20px rgba(17,153,142,0.5)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'transform 0.15s',
                }}
                onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.1)'}
                onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
              >
                <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
                  <path d="M6 8C6 6.9 6.9 6 8 6H24C25.1 6 26 6.9 26 8V18C26 19.1 25.1 20 24 20H18L14 26V20H8C6.9 20 6 19.1 6 18V8Z" fill="white"/>
                  <rect x="10" y="12" width="12" height="2" rx="1" fill="#11998e"/>
                  <rect x="10" y="9" width="8" height="2" rx="1" fill="#11998e" opacity="0.5"/>
                </svg>
              </button>
            </div>

            <button
              onClick={handleCancel}
              style={{
                width: '100%', padding: '11px',
                background: 'none',
                border: '1px solid rgba(231,76,60,0.5)',
                borderRadius: 12, color: '#e74c3c',
                fontSize: 13, fontWeight: 600, cursor: 'pointer',
              }}
            >
              ✕ Annuler la demande
            </button>
          </>
        )}
      </div>

      <style>{`
        @keyframes dotPulse {
          0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
          40% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

export default DuelPendingModal;