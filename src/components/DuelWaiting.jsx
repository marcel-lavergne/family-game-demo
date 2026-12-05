import React, { useState, useEffect } from 'react';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import './DuelWaiting.css';

function MiniCard({ card, size }) {
  const s = size || 36;
  if (card.isMatched && card.image && !card.isBonus) {
    return (
      <div style={{ width: s, height: s, borderRadius: 6, overflow: 'hidden', border: '2px solid #11998e' }}>
        <img src={card.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      </div>
    );
  }
  if (card.isBonus && card.isMatched) {
    return (
      <div style={{ width: s, height: s, borderRadius: 6, background: 'linear-gradient(135deg, #f953c6, #b91d73)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: s * 0.4, border: '2px solid #f953c6' }}>⭐</div>
    );
  }
  return (
    <div style={{ width: s, height: s, borderRadius: 6, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)' }} />
  );
}

function DuelWaiting({ duel, player, onDuelFinished, onAbandon, onBack }) {
  const [liveData, setLiveData]           = useState(duel);
  const [elapsed, setElapsed]             = useState(0);
  const [spectatorMode, setSpectatorMode] = useState(false);
  const [abandoning, setAbandoning]       = useState(false);

  const isChallenger = duel.challenger === player.uid;
  const myKey        = isChallenger ? 'challenger' : 'opponent';
  const opponentKey  = isChallenger ? 'opponent'   : 'challenger';
  const opponentName = isChallenger ? duel.opponentPseudo : duel.challengerPseudo;
  const isPuzzle     = duel.game === 'puzzle';
  const isBlindTest  = duel.game === 'blindtest';
  const isMemory     = duel.game === 'memory';
  const isAsync      = duel.mode === 'async';

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'duels', duel.id), (snap) => {
      const data = snap.data();
      if (!data) return;
      setLiveData({ id: snap.id, ...data });
      if (data.status === 'finished' || data.status === 'abandoned') {
        onDuelFinished({ id: snap.id, ...data });
      }
    }, logFirestoreError('attente du duel'));
    return () => unsub();
  }, [duel.id, onDuelFinished]);

  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

  async function handleAbandon() {
    if (abandoning) return;
    if (!window.confirm('Abandonner ce duel ?')) return;
    setAbandoning(true);

    // Les scores ne sont pas modifiés : celui de l'adversaire reste null s'il n'a pas joué,
    // c'est abandoned qui désigne le perdant.
    try {
      await updateDoc(doc(db, 'duels', duel.id), {
        status:     'finished',
        finishedAt: Date.now(),
        abandoned:  player.uid,
      });
      onAbandon?.();
    } catch (err) {
      logFirestoreError('duel : abandon')(err);
      setAbandoning(false);
    }
  }

  function formatTime(s) {
    if (s === null || s === undefined) return '00:00';
    const m = Math.floor(s / 60).toString().padStart(2, '0');
    return `${m}:${(s % 60).toString().padStart(2, '0')}`;
  }

  function formatScore(s) {
    if (s === null || s === undefined) return '...';
    return isPuzzle ? formatTime(s) : `${s} pts`;
  }

  const myScore       = liveData.scores?.[myKey];
  const opponentScore = liveData.scores?.[opponentKey];
  const opponentSpec  = liveData.spectator?.[opponentKey];
  const gameLabel     = isMemory ? '🃏 Memory' : isPuzzle ? '🧩 Puzzle' : '📸 Blind Test';

  function getOpponentStatusText() {
    if (opponentScore !== null && opponentScore !== undefined) return `${opponentName} a terminé`;
    if (isAsync) return `${opponentName} n'a pas encore joué`;
    return `${opponentName} joue en ce moment`;
  }

  // En différé, l'avance n'a de sens qu'une fois les deux parties jouées ;
  // en temps réel, on compare aussi au score diffusé pour le spectateur.
  function getLeadStatus() {
    if (myScore === null || myScore === undefined) return null;

    if (opponentScore !== null && opponentScore !== undefined) {
      if (isPuzzle) {
        if (myScore < opponentScore) return 'leading';
        if (myScore > opponentScore) return 'trailing';
        return 'tied';
      }
      if (myScore > opponentScore) return 'leading';
      if (myScore < opponentScore) return 'trailing';
      return 'tied';
    }

    if (isAsync) return null;

    const liveScore = opponentSpec?.score;
    if (liveScore === null || liveScore === undefined) return null;
    if (isPuzzle) {
      if (myScore < liveScore) return 'leading';
      if (myScore > liveScore) return 'trailing';
      return 'tied';
    }
    if (myScore > liveScore) return 'leading';
    if (myScore < liveScore) return 'trailing';
    return 'tied';
  }

  const leadStatus = getLeadStatus();
  const leadConfig = {
    leading:  { text: '🟢 Tu mènes !',         color: '#11998e' },
    trailing: { text: '🔴 Tu es derrière...',  color: '#e74c3c' },
    tied:     { text: '🟡 Égalité !',           color: '#f7971e' },
  };

  function MemoryPOV() {
    if (!opponentSpec) {
      return (
        <div className="duel-spec-waiting">
          <div className="duel-waiting-dots"><span /><span /><span /></div>
          <p style={{ marginTop: 10, fontSize: 13, color: '#aaa' }}>En attente des données de {opponentName}...</p>
        </div>
      );
    }
    const boardCards   = opponentSpec.boardCards || [];
    const matchedCount = opponentSpec.matchedPairs || 0;
    const totalPairs   = opponentSpec.totalPairs || 8;
    const cols         = opponentSpec.cols || 4;
    const matchedPct   = (matchedCount / totalPairs) * 100;
    const containerW   = 280;
    const gap          = 4;
    const cardSize     = Math.floor((containerW - (cols - 1) * gap) / cols);

    return (
      <div className="duel-spec-pov">
        <div style={{ display: 'flex', gap: 12, marginBottom: 10, justifyContent: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#11998e' }}>{opponentSpec.score || 0}</div>
            <div style={{ fontSize: 10, color: '#aaa' }}>score</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'white' }}>{opponentSpec.moves || 0}</div>
            <div style={{ fontSize: 10, color: '#aaa' }}>coups</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'white' }}>{formatTime(opponentSpec.time || 0)}</div>
            <div style={{ fontSize: 10, color: '#aaa' }}>temps</div>
          </div>
        </div>
        <div style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#aaa', marginBottom: 4 }}>
            <span>Paires</span>
            <span style={{ color: '#11998e', fontWeight: 700 }}>{matchedCount} / {totalPairs}</span>
          </div>
          <div style={{ height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${matchedPct}%`, background: 'linear-gradient(90deg, #11998e, #38ef7d)', borderRadius: 3, transition: 'width 0.4s ease' }} />
          </div>
        </div>
        {boardCards.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, ${cardSize}px)`, gap: `${gap}px`, margin: '0 auto', width: 'fit-content' }}>
            {boardCards.map((card) => <MiniCard key={card.id} card={card} size={cardSize} />)}
          </div>
        ) : (
          <p style={{ fontSize: 12, color: '#aaa', textAlign: 'center' }}>Plateau en cours de chargement...</p>
        )}
        {opponentSpec.finished && (
          <div style={{ marginTop: 10, textAlign: 'center', fontSize: 12, color: '#11998e', fontWeight: 700 }}>
            ✓ {opponentName} a terminé
          </div>
        )}
      </div>
    );
  }

  function SpectatorPOV() {
    if (isMemory) return <MemoryPOV />;
    if (!opponentSpec) {
      return (
        <div className="duel-spec-waiting">
          <div className="duel-waiting-dots"><span /><span /><span /></div>
          <p style={{ marginTop: 10, fontSize: 13, color: '#aaa' }}>En attente des données de {opponentName}...</p>
        </div>
      );
    }
    if (isBlindTest) {
      const photoIndex  = opponentSpec.photoIndex || 0;
      const totalPhotos = opponentSpec.totalPhotos || 12;
      const livePct     = (photoIndex / totalPhotos) * 100;
      const blurPx      = opponentSpec.blurAmount ?? 15;
      return (
        <div className="duel-spec-pov">
          {opponentSpec.currentPhotoSrc && (
            <div className="duel-spec-photo">
              <img src={opponentSpec.currentPhotoSrc} alt="live" style={{ filter: `blur(${blurPx}px)`, transition: 'filter 0.5s ease' }} />
            </div>
          )}
          <div className="duel-spec-row"><span className="duel-spec-label">Photo</span><span className="duel-spec-value">{photoIndex + 1} / {totalPhotos}</span></div>
          <div className="duel-spec-progress"><div className="duel-spec-progress__fill" style={{ width: `${livePct}%` }} /></div>
          <div className="duel-spec-row"><span className="duel-spec-label">Score live</span><span className="duel-spec-value duel-spec-value--score">{opponentSpec.score || 0} pts</span></div>
          <div className="duel-spec-row"><span className="duel-spec-label">Bons</span><span className="duel-spec-value" style={{ color: '#11998e' }}>{opponentSpec.correct || 0}</span></div>
        </div>
      );
    }
    if (isPuzzle) {
      const spec            = opponentSpec;
      const correctlyPlaced = spec?.correctlyPlaced ?? 0;
      const totalPieces     = spec?.totalPieces ?? 9;
      const pct             = (correctlyPlaced / totalPieces) * 100;
      const cols            = spec?.cols || 3;
      const rows            = spec?.rows || 3;
      const pieceState      = spec?.pieceState || [];
      const specPhoto       = spec?.photo || '';
      const CELL_SIZE       = Math.min(Math.floor(260 / cols), 48);
      return (
        <div className="duel-spec-pov">
          <div className="duel-spec-row"><span className="duel-spec-label">Correctement placées</span><span className="duel-spec-value" style={{ color: '#11998e' }}>{correctlyPlaced} / {totalPieces}</span></div>
          <div className="duel-spec-progress"><div className="duel-spec-progress__fill" style={{ width: `${pct}%` }} /></div>
          {pieceState.length > 0 && specPhoto && (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, ${CELL_SIZE}px)`, gap: 2, margin: '10px auto 4px', width: 'fit-content', borderRadius: 8, overflow: 'hidden', padding: 2 }}>
              {Array.from({ length: rows * cols }, (_, slotId) => {
                const piece     = pieceState.find((p) => p.placed && p.placedSlot === slotId);
                const isCorrect = piece && piece.placedSlot === piece.id;
                if (piece) return (
                  <div key={slotId} style={{ width: CELL_SIZE, height: CELL_SIZE, backgroundImage: `url(${specPhoto})`, backgroundSize: `${cols * CELL_SIZE}px ${rows * CELL_SIZE}px`, backgroundPosition: `-${piece.col * CELL_SIZE}px -${piece.row * CELL_SIZE}px`, outline: isCorrect ? '2px solid #11998e' : '2px solid #e74c3c', outlineOffset: '-2px', opacity: isCorrect ? 1 : 0.6 }} />
                );
                return <div key={slotId} style={{ width: CELL_SIZE, height: CELL_SIZE, background: '#eee', border: '1px dashed #ddd' }} />;
              })}
            </div>
          )}
          <div className="duel-spec-row" style={{ marginTop: 6 }}><span className="duel-spec-label">Temps</span><span className="duel-spec-value">{formatTime(spec?.time || 0)}</span></div>
        </div>
      );
    }
    return null;
  }

  return (
    <div className="duel-waiting-overlay">
      <div className="duel-waiting-card">

        {!spectatorMode ? (
          <>
            <div className="duel-waiting-emoji">⏳</div>
            <h2>Partie terminée !</h2>
            <p className="duel-waiting-subtitle">
              En attente de <strong>{opponentName}</strong>...
            </p>
            <div className="duel-waiting-game">
              {gameLabel}{duel.game !== 'blindtest' ? ` — ${duel.level}` : ''}
            </div>

            <div className="duel-waiting-my-score">
              <span className="duel-waiting-my-score__label">Ton score</span>
              <span className="duel-waiting-my-score__value">{formatScore(myScore)}</span>
            </div>

            <div className="duel-waiting-opponent">
              <div className="duel-waiting-opponent__label">{getOpponentStatusText()}</div>
              {opponentScore !== null && opponentScore !== undefined ? (
                <div className="duel-waiting-opponent__score">
                  Score : <strong>{formatScore(opponentScore)}</strong>
                </div>
              ) : (
                !isAsync && (
                  <div className="duel-waiting-dots"><span /><span /><span /></div>
                )
              )}
              {leadStatus && (
                <div className="duel-waiting-lead" style={{ color: leadConfig[leadStatus].color }}>
                  {leadConfig[leadStatus].text}
                </div>
              )}
            </div>

            <div className="duel-waiting-timer">Attente : {formatTime(elapsed)}</div>

            {!isAsync && (
              <button className="duel-waiting-spectate-btn" onClick={() => setSpectatorMode(true)}>
                👁️ Observer la partie en direct
              </button>
            )}

            {/* En différé, quitter cet écran n'est pas un abandon : la partie est déjà jouée. */}
            {isAsync ? (
              <button
                onClick={() => onBack?.()}
                style={{
                  marginTop: 10, width: '100%', padding: '12px',
                  background: 'linear-gradient(135deg, #11998e, #38ef7d)',
                  border: 'none', borderRadius: 10, color: 'white',
                  fontSize: 14, cursor: 'pointer', fontWeight: 700,
                }}
              >
                ← Retour au menu
              </button>
            ) : null}

            <button
              onClick={handleAbandon}
              disabled={abandoning}
              style={{
                marginTop: 8, width: '100%', padding: '10px',
                background: 'none', border: '1px solid rgba(231,76,60,0.4)',
                borderRadius: 10, color: '#e74c3c', fontSize: 13,
                cursor: 'pointer', fontWeight: 600,
              }}
            >
              {abandoning ? 'Abandon en cours...' : '🏳️ Abandonner le duel'}
            </button>
          </>
        ) : (
          <>
            <div className="duel-waiting-spectate-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#e74c3c', display: 'inline-block', animation: 'dotPulse 1s ease infinite' }} />
                <span>LIVE — {opponentName}</span>
              </div>
              <button className="duel-waiting-back-btn" onClick={() => setSpectatorMode(false)}>← Retour</button>
            </div>

            <div className="duel-waiting-scores">
              <div className="duel-waiting-score-box duel-waiting-score-box--me">
                <span className="duel-waiting-score-box__name">Toi</span>
                <span className="duel-waiting-score-box__value">{formatScore(myScore)}</span>
                <span className="duel-waiting-score-box__badge">✓ Terminé</span>
              </div>
              <span className="duel-waiting-vs">VS</span>
              <div className="duel-waiting-score-box duel-waiting-score-box--them">
                <span className="duel-waiting-score-box__name">{opponentName}</span>
                <span className="duel-waiting-score-box__value">
                  {opponentSpec?.score !== undefined ? `${opponentSpec.score} pts` : '...'}
                </span>
                <div className="duel-waiting-dots" style={{ marginTop: 2 }}><span /><span /><span /></div>
              </div>
            </div>

            {leadStatus && (
              <div className="duel-waiting-leading" style={{ color: leadConfig[leadStatus].color, borderColor: leadConfig[leadStatus].color + '30' }}>
                {leadConfig[leadStatus].text}
              </div>
            )}

            <div className="duel-spec-section"><SpectatorPOV /></div>
            <div className="duel-waiting-timer" style={{ marginTop: 10 }}>Attente : {formatTime(elapsed)}</div>
          </>
        )}
      </div>
    </div>
  );
}

export default DuelWaiting;