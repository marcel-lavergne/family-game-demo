import React, { useState } from 'react';
import './Scores.css';

function formatTime(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

const NIVEAUX = ['Facile', 'Normal', 'Difficile', 'Expert'];

function normalizeLevel(niveau) {
  if (!niveau) return 'Normal';
  const n = niveau.trim();
  if (n === 'Facile' || n === 'facile' || n === 'easy')      return 'Facile';
  if (n === 'Normal' || n === 'normal')                       return 'Normal';
  if (n === 'Difficile' || n === 'difficile' || n === 'hard') return 'Difficile';
  if (n === 'Expert' || n === 'expert')                       return 'Expert';
  return 'Normal';
}

function normalizeGame(jeu) {
  if (!jeu) return 'memory';
  if (jeu === 'puzzle') return 'puzzle';
  return 'memory';
}

function Scores({ scores, scoresBlindTest, players = [], onBack }) {
  // Les scores sont regroupés par uid (les pseudos peuvent être en double).
  // On affiche le pseudo actuel du joueur, sinon celui enregistré avec le score.
  const currentPseudo = Object.fromEntries(players.map((p) => [p.uid, p.pseudo]));
  const pseudoOf      = (s) => currentPseudo[s.uid] || s.pseudo || '?';

  const [game, setGame]               = useState('memory');
  const [tab, setTab]                 = useState('score');
  const [activeLevel, setActiveLevel] = useState('Facile');
  const [bestOnly, setBestOnly]       = useState(true);

  function medal(i) {
    if (i === 0) return '🥇';
    if (i === 1) return '🥈';
    if (i === 2) return '🥉';
    return `${i + 1}.`;
  }

  function levelColor(n) {
    if (n === 'Facile')    return '#11998e';
    if (n === 'Normal')    return '#4facfe';
    if (n === 'Difficile') return '#f7971e';
    return '#f953c6';
  }

  function bestPerPlayer(list, criteria) {
    const map = {};
    list.forEach((s) => {
      const id = s.uid;
      if (!map[id]) {
        map[id] = s;
      } else {
        if (criteria === 'score' && (s.score || 0) > (map[id].score || 0)) map[id] = s;
        if (criteria === 'time'  && s.time < map[id].time)                  map[id] = s;
        if (criteria === 'moves' && s.moves < map[id].moves)                map[id] = s;
      }
    });
    return Object.values(map).sort((a, b) => {
      if (criteria === 'score') return (b.score || 0) - (a.score || 0);
      if (criteria === 'time')  return a.time - b.time;
      return a.moves - b.moves;
    });
  }

  const gameScores = scores.filter((s) => normalizeGame(s.jeu) === game);
  const filtered   = gameScores.filter((s) => normalizeLevel(s.niveau) === activeLevel);
  const byScore    = [...filtered].sort((a, b) => (b.score || 0) - (a.score || 0));
  const byTime     = [...filtered].sort((a, b) => a.time - b.time);
  const byMoves    = [...filtered].sort((a, b) => a.moves - b.moves);
  const source     = tab === 'score' ? byScore : tab === 'time' ? byTime : byMoves;
  const list       = bestOnly ? bestPerPlayer(source, tab) : source;

  const btBest = {};
  (scoresBlindTest || []).forEach((s) => {
    if (!btBest[s.uid] || s.score > btBest[s.uid].score) btBest[s.uid] = s;
  });
  const blindTestList = Object.values(btBest).sort((a, b) => b.score - a.score);

  return (
    <div className="scores-page">
      <div className="scores-card">

        <div className="scores-card__header">
          <h2>🏆 Classement</h2>
          <div className="game-tabs">
            <button className={`game-tab ${game === 'memory' ? 'active' : ''}`}
              onClick={() => { setGame('memory'); setTab('score'); setActiveLevel('Facile'); }}>
              🃏 Memory
            </button>
            <button className={`game-tab ${game === 'puzzle' ? 'active' : ''}`}
              onClick={() => { setGame('puzzle'); setTab('time'); setActiveLevel('Facile'); }}>
              🧩 Puzzle
            </button>
            <button className={`game-tab ${game === 'blindtest' ? 'active' : ''}`}
              onClick={() => setGame('blindtest')}>
              📸 Blind Test
            </button>
          </div>
        </div>

        <div className="scores-card__body">
          {game !== 'blindtest' && (
            <>
              <div className="level-tabs">
                {NIVEAUX.map((n) => (
                  <button key={n}
                    className={`level-tab ${activeLevel === n ? 'active' : ''}`}
                    style={activeLevel === n ? { borderColor: levelColor(n), color: levelColor(n) } : {}}
                    onClick={() => setActiveLevel(n)}>
                    {n}
                  </button>
                ))}
              </div>

              <div className="score-tabs">
                {game !== 'puzzle' && (
                  <button className={`score-tab ${tab === 'score' ? 'active' : ''}`} onClick={() => setTab('score')}>⭐ Score</button>
                )}
                <button className={`score-tab ${tab === 'time' ? 'active' : ''}`} onClick={() => setTab('time')}>⏱ Temps</button>
                {game !== 'puzzle' && (
                  <button className={`score-tab ${tab === 'moves' ? 'active' : ''}`} onClick={() => setTab('moves')}>🎯 Coups</button>
                )}
              </div>

              <label className="best-only-toggle">
                <div className={`toggle-track ${bestOnly ? 'on' : ''}`} onClick={() => setBestOnly(!bestOnly)}>
                  <div className="toggle-thumb" />
                </div>
                <span>Meilleur score par joueur uniquement</span>
              </label>

              {list.length === 0 ? (
                <p className="no-scores">Aucune partie {game === 'puzzle' ? 'Puzzle' : 'Memory'} en mode {activeLevel}.</p>
              ) : (
                <ul className="ranking-list">
                  {list.map((s, i) => (
                    <li key={i} className={`ranking-item ${i < 3 ? 'podium' : ''}`}>
                      <span className="medal">{medal(i)}</span>
                      <span className="ranking-name">{pseudoOf(s)}</span>
                      <div className="ranking-stats">
                        {tab === 'score' && <span className="ranking-main">{s.score || 0} pts</span>}
                        {tab === 'time'  && <span className="ranking-main">{formatTime(s.time)}</span>}
                        {tab === 'moves' && <span className="ranking-main">{s.moves} coups</span>}
                        {game !== 'puzzle' && (
                          <div className="ranking-secondary">
                            {tab !== 'score' && <span>⭐ {s.score || 0} pts</span>}
                            {tab !== 'time'  && <span>⏱ {formatTime(s.time)}</span>}
                            {tab !== 'moves' && <span>🎯 {s.moves} coups</span>}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {game === 'blindtest' && (
            <>
              {blindTestList.length === 0 ? (
                <p className="no-scores">Aucune partie de Blind Test pour l'instant.</p>
              ) : (
                <ul className="ranking-list">
                  {blindTestList.map((s, i) => (
                    <li key={i} className={`ranking-item ${i < 3 ? 'podium' : ''}`}>
                      <span className="medal">{medal(i)}</span>
                      <span className="ranking-name">{pseudoOf(s)}</span>
                      <div className="ranking-stats">
                        <span className="ranking-main">{s.score} pts</span>
                        <div className="ranking-secondary">
                          <span>✅ {s.correct} bons</span>
                          <span>❌ {s.errors} erreurs</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="scores-card__footer">
          <button className="back-btn" onClick={onBack}>← Retour</button>
        </div>

      </div>
    </div>
  );
}

export default Scores;
