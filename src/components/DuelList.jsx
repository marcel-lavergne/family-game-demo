import React, { useState } from 'react';
import { updateDoc, doc } from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import { privateChatId, sendChatMessage } from '../chatMessages';
import './DuelList.css';

const isSet = (v) => v !== null && v !== undefined;

function DuelList({ player, duels, onBack, onStartDuel, onViewResult }) {
  const [tab, setTab] = useState('pending');
  const uid = player.uid;

  const otherPseudo = (duel) => (duel.challenger === uid ? duel.opponentPseudo : duel.challengerPseudo);
  const otherUid    = (duel) => (duel.challenger === uid ? duel.opponent : duel.challenger);

  const pending = duels.filter((d) => d.opponent === uid && d.status === 'pending');
  const toPlay  = duels.filter((d) =>
    d.opponent === uid && d.status === 'accepted' && d.mode === 'async' && !isSet(d.scores?.opponent)
  );
  const inProgress = duels.filter((d) => d.mode === 'async' && (
    (d.challenger === uid && ['pending', 'accepted'].includes(d.status) && isSet(d.scores?.challenger)) ||
    (d.opponent   === uid && d.status === 'accepted' && isSet(d.scores?.opponent))
  ));
  const history = duels
    .filter((d) => d.status === 'finished')
    .sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));

  async function acceptDuel(duel) {
    try {
      await updateDoc(doc(db, 'duels', duel.id), { status: 'accepted', acceptedAt: Date.now() });
      onStartDuel(duel);
    } catch (err) {
      logFirestoreError('duel : acceptation')(err);
    }
  }

  async function closeDuel(duel, text) {
    try {
      await updateDoc(doc(db, 'duels', duel.id), { status: 'refused' });
      await sendChatMessage(privateChatId(uid, otherUid(duel)), player, text, 'system');
    } catch (err) {
      logFirestoreError('duel : refus ou annulation')(err);
    }
  }

  function refuseDuel(duel) {
    closeDuel(duel, `❌ ${player.pseudo} a refusé ta demande de duel.`);
  }

  function cancelDuel(duel) {
    closeDuel(duel, `❌ ${player.pseudo} a annulé la demande de duel.`);
  }

  function formatScore(s, game) {
    if (s === null || s === undefined) return '—';
    if (game === 'puzzle') {
      return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
    }
    return `${s} pts`;
  }

  function getResult(duel) {
    const myScore    = duel.challenger === uid ? duel.scores.challenger : duel.scores.opponent;
    const theirScore = duel.challenger === uid ? duel.scores.opponent   : duel.scores.challenger;
    const isPuzzle   = duel.game === 'puzzle';
    if (myScore === null || theirScore === null) return 'pending';
    if (isPuzzle) return myScore < theirScore ? 'win' : myScore > theirScore ? 'lose' : 'tie';
    return myScore > theirScore ? 'win' : myScore < theirScore ? 'lose' : 'tie';
  }

  function gameLabel(game) {
    return game === 'memory' ? '🃏 Memory' : game === 'puzzle' ? '🧩 Puzzle' : '📸 Blind Test';
  }

  const sectionLabel = {
    fontSize: 11, color: '#aaa', margin: '12px 0 4px',
    textTransform: 'uppercase', letterSpacing: 1,
  };

  const pendingCount = pending.length + toPlay.length + inProgress.length;

  return (
    <div className="duellist-page">
      <div className="duellist-card">
        <h2>⚔️ Duels</h2>

        <div className="duellist-tabs">
          <button className={`duellist-tab ${tab === 'pending' ? 'active' : ''}`} onClick={() => setTab('pending')}>
            En attente {pendingCount > 0 && <span className="duellist-badge">{pendingCount}</span>}
          </button>
          <button className={`duellist-tab ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>
            Historique
          </button>
        </div>

        {tab === 'pending' && (
          <>
            {pending.length > 0 && (
              <>
                <p style={sectionLabel}>À accepter</p>
                <ul className="duellist-list">
                  {pending.map((duel) => (
                    <li key={duel.id} className="duellist-item duellist-item--pending">
                      <div className="duellist-item__info">
                        <span className="duellist-item__name">{duel.challengerPseudo} te défie</span>
                        <span className="duellist-item__meta">
                          {gameLabel(duel.game)}
                          {duel.game !== 'blindtest' && ` — ${duel.level}`}
                          {' · '}⏳ Différé
                        </span>
                      </div>
                      <div className="duellist-item__actions">
                        <button className="duellist-btn duellist-btn--accept" onClick={() => acceptDuel(duel)}>✓ Jouer</button>
                        <button className="duellist-btn duellist-btn--refuse" onClick={() => refuseDuel(duel)}>✗</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {toPlay.length > 0 && (
              <>
                <p style={sectionLabel}>À jouer</p>
                <ul className="duellist-list">
                  {toPlay.map((duel) => (
                    <li key={duel.id} className="duellist-item duellist-item--pending">
                      <div className="duellist-item__info">
                        <span className="duellist-item__name">{duel.challengerPseudo} t'attend</span>
                        <span className="duellist-item__meta">
                          {gameLabel(duel.game)}
                          {duel.game !== 'blindtest' && ` — ${duel.level}`}
                        </span>
                      </div>
                      <div className="duellist-item__actions">
                        <button className="duellist-btn duellist-btn--accept" onClick={() => onStartDuel(duel)}>▶ Jouer</button>
                        <button className="duellist-btn duellist-btn--refuse" onClick={() => cancelDuel(duel)}>✗</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {inProgress.length > 0 && (
              <>
                <p style={sectionLabel}>En attente de l'adversaire</p>
                <ul className="duellist-list">
                  {inProgress.map((duel) => {
                    const isChallenger = duel.challenger === uid;
                    const myScore      = isChallenger ? duel.scores?.challenger : duel.scores?.opponent;
                    return (
                      <li key={duel.id} className="duellist-item">
                        <div className="duellist-item__result" style={{ color: '#f7971e' }}>⏳</div>
                        <div className="duellist-item__info">
                          <span className="duellist-item__name">{otherPseudo(duel)}</span>
                          <span className="duellist-item__meta">
                            {gameLabel(duel.game)}
                            {duel.game !== 'blindtest' && ` — ${duel.level}`}
                          </span>
                        </div>
                        <div className="duellist-item__scores">
                          <span style={{ fontWeight: 800, color: '#11998e' }}>{formatScore(myScore, duel.game)}</span>
                          <span style={{ fontSize: 10, color: '#bbb' }}>ton score</span>
                        </div>
                        <button
                          className="duellist-btn duellist-btn--refuse"
                          onClick={() => cancelDuel(duel)}
                          title="Annuler ce duel"
                          style={{ marginLeft: 6, flexShrink: 0 }}
                        >
                          ✗
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {pendingCount === 0 && (
              <p className="duellist-empty">Aucun défi en attente. 🎉</p>
            )}
          </>
        )}

        {tab === 'history' && (
          <>
            {history.length === 0 ? (
              <p className="duellist-empty">Aucun duel terminé.</p>
            ) : (
              <ul className="duellist-list">
                {history.map((duel) => {
                  const result       = getResult(duel);
                  const myScore      = duel.challenger === uid ? duel.scores.challenger : duel.scores.opponent;
                  const theirScore   = duel.challenger === uid ? duel.scores.opponent   : duel.scores.challenger;
                  const resultConfig = {
                    win:  { emoji: '🏆', color: '#11998e' },
                    lose: { emoji: '😤', color: '#e74c3c' },
                    tie:  { emoji: '🤝', color: '#f7971e' },
                  }[result] || { emoji: '—', color: '#aaa' };

                  return (
                    <li
                      key={duel.id}
                      className="duellist-item"
                      onClick={() => onViewResult?.(duel)}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="duellist-item__result" style={{ color: resultConfig.color }}>
                        {resultConfig.emoji}
                      </div>
                      <div className="duellist-item__info">
                        <span className="duellist-item__name">vs {otherPseudo(duel)}</span>
                        <span className="duellist-item__meta">
                          {gameLabel(duel.game)}
                          {duel.game !== 'blindtest' && ` — ${duel.level}`}
                        </span>
                      </div>
                      <div className="duellist-item__scores">
                        <span style={{ fontWeight: 800, color: resultConfig.color }}>
                          {formatScore(myScore, duel.game)}
                        </span>
                        <span style={{ fontSize: 10, color: '#bbb' }}>
                          vs {formatScore(theirScore, duel.game)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        <button className="duellist-back" onClick={onBack}>← Retour</button>
      </div>
    </div>
  );
}

export default DuelList;