import React, { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import { FAMILY_MEMBERS } from '../demo/familyData';
import { PSEUDO_MIN, PSEUDO_MAX } from './Login';
import './Profil.css';

// Avatars proposés : la première photo de chaque animal.
const AVATARS = FAMILY_MEMBERS.map((m) => ({ src: m.photos[0], name: m.name }));

// Le pseudo et la photo affichés viennent d'App, qui écoute joueurs/{uid} en direct :
// ici on se contente d'écrire dans Firestore.
function Profil({ player, playerPhoto, onBack }) {
  const [pseudo, setPseudo]             = useState(player.pseudo);
  const [error, setError]               = useState('');
  const [success, setSuccess]           = useState('');
  const [savingPhoto, setSavingPhoto]   = useState(false);
  const [photoSuccess, setPhotoSuccess] = useState('');
  const [copyLabel, setCopyLabel]       = useState('Copier');

  const playerRef = doc(db, 'joueurs', player.uid);
  // Les pseudos ne sont pas uniques : cet identifiant permet de retrouver les données
  // d'un joueur qui en demande la suppression.
  const shortId = player.uid.slice(0, 6);

  async function copyShortId() {
    try {
      await navigator.clipboard.writeText(shortId);
      setCopyLabel('Copié !');
    } catch {
      setCopyLabel('Copie impossible');
    }
    setTimeout(() => setCopyLabel('Copier'), 2000);
  }

  async function savePhoto(url) {
    setSavingPhoto(true);
    setPhotoSuccess('');
    try {
      await updateDoc(playerRef, { photo: url });
      if (url) {
        setPhotoSuccess('Photo mise à jour !');
        setTimeout(() => setPhotoSuccess(''), 2500);
      }
    } catch (err) {
      logFirestoreError('photo de profil')(err);
      setPhotoSuccess('');
      setError("La photo n'a pas pu être enregistrée.");
    } finally {
      setSavingPhoto(false);
    }
  }

  async function handleChangePseudo(e) {
    e.preventDefault();
    setError(''); setSuccess('');
    const clean = pseudo.trim();
    if (clean.length < PSEUDO_MIN || clean.length > PSEUDO_MAX) {
      setError(`Ton pseudo doit faire entre ${PSEUDO_MIN} et ${PSEUDO_MAX} caractères !`);
      return;
    }
    if (clean === player.pseudo) return;
    try {
      await updateDoc(playerRef, { pseudo: clean });
      setPseudo(clean);
      setSuccess('Pseudo mis à jour !');
    } catch (err) {
      logFirestoreError('pseudo')(err);
      setError("Le pseudo n'a pas pu être enregistré.");
    }
  }

  return (
    <div className="profil-overlay">
      <div className="profil-card">

        <div className="profil-card__header">
          {playerPhoto ? (
            <img src={playerPhoto} alt={player.pseudo} className="profil-avatar-img" />
          ) : (
            <div className="profil-avatar-placeholder">👤</div>
          )}
          <h2>Mon profil</h2>
          <p className="profil-name">{player.pseudo}</p>
          <p className="profil-id">
            Identifiant : <code>{shortId}</code>
            <button type="button" className="profil-id-copy" onClick={copyShortId}>{copyLabel}</button>
          </p>
        </div>

        <div className="profil-card__body">

          <h3>Ma photo de profil</h3>

          {playerPhoto && (
            <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src={playerPhoto} alt="actuelle" style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', border: '2px solid #11998e' }} />
              <span style={{ fontSize: 13, color: '#11998e', fontWeight: 700 }}>Photo actuelle</span>
              <button onClick={() => savePhoto(null)} disabled={savingPhoto} style={{ marginLeft: 'auto', fontSize: 12, color: '#e74c3c', background: 'none', border: '1px solid #e74c3c', borderRadius: 8, padding: '4px 8px', cursor: 'pointer' }}>
                Retirer
              </button>
            </div>
          )}

          {photoSuccess && <p className="profil-success">{photoSuccess}</p>}

          <div className="profil-photo-grid">
            {AVATARS.map(({ src, name }) => (
              <button
                key={src}
                className={`profil-photo-option ${playerPhoto === src ? 'selected' : ''}`}
                onClick={() => savePhoto(src)}
                disabled={savingPhoto}
                title={`Choisir ${name}`}
              >
                <img src={src} alt={name} />
                {playerPhoto === src && <span className="profil-photo-check">✓</span>}
              </button>
            ))}
          </div>

          <h3 style={{ marginTop: 24 }}>Changer mon pseudo</h3>
          <form onSubmit={handleChangePseudo}>
            <input
              type="text"
              placeholder="Nouveau pseudo"
              value={pseudo}
              maxLength={PSEUDO_MAX}
              onChange={(e) => setPseudo(e.target.value)}
              className="profil-input"
            />
            {error   && <p className="profil-error">{error}</p>}
            {success && <p className="profil-success">{success}</p>}
            <button type="submit" className="profil-btn">Mettre à jour →</button>
          </form>

        </div>

        <div className="profil-card__footer">
          <button className="back-btn" onClick={onBack}>← Retour</button>
        </div>

      </div>
    </div>
  );
}

export default Profil;
