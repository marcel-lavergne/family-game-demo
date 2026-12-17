import React, { useState } from 'react';
import { signInAnonymously } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, demoExpiresAt } from '../firebase';
import { MENTIONS_HASH } from './MentionsLegales';
import './Login.css';

export const PSEUDO_MIN = 2;
export const PSEUDO_MAX = 20;

// Écran d'entrée de la démo : connexion anonyme + choix d'un pseudo.
// Les doublons de pseudo sont acceptés : l'uid est le seul identifiant.
function Login({ onLogin }) {
  const [pseudo, setPseudo]   = useState('');
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const clean = pseudo.trim();
    if (clean.length < PSEUDO_MIN || clean.length > PSEUDO_MAX) {
      setError(`Ton pseudo doit faire entre ${PSEUDO_MIN} et ${PSEUDO_MAX} caractères !`);
      return;
    }

    setLoading(true);
    try {
      const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
      await setDoc(doc(db, 'joueurs', user.uid), {
        pseudo:    clean,
        photo:     null,
        createdAt: serverTimestamp(),
        expiresAt: demoExpiresAt(),
      });
      onLogin({ uid: user.uid, pseudo: clean, photo: null });
    } catch (err) {
      console.error(err);
      setError('Connexion impossible, réessaie dans un instant.');
      setLoading(false);
    }
  }

  return (
    <div className="login-overlay">
      <div className="login-card">
        <div className="login-logo">🎮</div>
        <h2>Family Game</h2>
        <p className="login-subtitle">Choisis un pseudo pour jouer !</p>
        <form onSubmit={handleSubmit}>
          <input
            type="text"
            placeholder="Ton pseudo"
            value={pseudo}
            maxLength={PSEUDO_MAX}
            onChange={(e) => setPseudo(e.target.value)}
            className="login-input"
            autoFocus
          />
          {error && <p className="login-error">{error}</p>}
          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? 'Connexion…' : 'Jouer →'}
          </button>
        </form>
        <p className="login-hint">
          Ouvre un 2e onglet pour jouer contre toi-même.
        </p>
        <a href={MENTIONS_HASH} className="login-legal">Mentions légales</a>
      </div>
    </div>
  );
}

export default Login;
