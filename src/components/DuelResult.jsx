import React, { useEffect, useRef } from 'react';
import './DuelResult.css';

function DuelResult({ duel, player, onBack, onClose }) {
  const canvasRef = useRef(null);
  const animRef   = useRef(null);

  const handleClose = onBack || onClose;

  const isChallenger = duel.challenger === player.uid;
  const myKey        = isChallenger ? 'challenger' : 'opponent';
  const theirKey     = isChallenger ? 'opponent'   : 'challenger';
  const opponentName = isChallenger ? duel.opponentPseudo : duel.challengerPseudo;

  const myScore    = duel.scores[myKey];
  const theirScore = duel.scores[theirKey];
  const isPuzzle   = duel.game === 'puzzle';

  const iAbandoned    = duel.abandoned === player.uid;
  const theyAbandoned = duel.abandoned && duel.abandoned !== player.uid;

  let result;
  if (iAbandoned) {
    result = 'lose';
  } else if (theyAbandoned) {
    result = 'win';
  } else if (myScore === null || theirScore === null) {
    result = 'pending';
  } else if (isPuzzle) {
    result = myScore < theirScore ? 'win' : myScore > theirScore ? 'lose' : 'tie';
  } else {
    result = myScore > theirScore ? 'win' : myScore < theirScore ? 'lose' : 'tie';
  }

  function formatScore(s) {
    if (s === null || s === undefined) return '—';
    if (isPuzzle) {
      const m   = Math.floor(s / 60).toString().padStart(2, '0');
      const sec = (s % 60).toString().padStart(2, '0');
      return `${m}:${sec}`;
    }
    return `${s} pts`;
  }

  useEffect(() => {
    if (result !== 'win') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx     = canvas.getContext('2d');
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    const COLORS = ['#4a90e2', '#2ecc71', '#e74c3c', '#f39c12', '#9b59b6', '#1abc9c'];
    const pieces  = Array.from({ length: 100 }, () => ({
      x: Math.random() * canvas.width, y: Math.random() * -200,
      size: 6 + Math.random() * 8, color: COLORS[Math.floor(Math.random() * COLORS.length)],
      speedY: 2 + Math.random() * 3, speedX: -1 + Math.random() * 2,
      rotation: Math.random() * 360, rotationSpeed: -3 + Math.random() * 6,
    }));
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
        p.y += p.speedY; p.x += p.speedX; p.rotation += p.rotationSpeed;
        if (p.y > canvas.height) { p.y = -50; p.x = Math.random() * canvas.width; }
      });
      animRef.current = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(animRef.current);
  }, [result]);

  const emoji    = result === 'win' ? '🏆' : result === 'lose' ? '😤' : '🤝';
  const title    = result === 'win' ? 'Victoire !' : result === 'lose' ? 'Défaite...' : 'Égalité !';
  const subtitle = iAbandoned
    ? 'Tu as abandonné le duel.'
    : theyAbandoned
    ? `${opponentName} a abandonné !`
    : result === 'win'
    ? `Tu as battu ${opponentName} !`
    : result === 'lose'
    ? `${opponentName} a gagné cette fois !`
    : 'Match nul !';

  const gameLabel = duel.game === 'memory' ? '🃏 Memory' : duel.game === 'puzzle' ? '🧩 Puzzle' : '📸 Blind Test';

  // result tient déjà compte d'un abandon : celui qui n'a pas abandonné gagne.
  const myBoxWinner    = result === 'win';
  const theirBoxWinner = result === 'lose';

  return (
    <div className="duel-result-overlay">
      {result === 'win' && <canvas ref={canvasRef} className="duel-result-canvas" />}
      <div className="duel-result-card">
        <div className="duel-result-badge">{gameLabel} — {duel.level}</div>
        <span className="duel-result-emoji">{emoji}</span>
        <h2>{title}</h2>
        <p className="duel-result-subtitle">{subtitle}</p>

        <div className="duel-result-scores">
          <div className={`duel-result-score ${myBoxWinner ? 'winner' : ''}`}>
            <span className="duel-result-score__name">Toi</span>
            <span className="duel-result-score__value">
              {iAbandoned ? '🏳️ Abandonné' : formatScore(myScore)}
            </span>
          </div>
          <span className="duel-result-score__vs">VS</span>
          <div className={`duel-result-score ${theirBoxWinner ? 'winner' : ''}`}>
            <span className="duel-result-score__name">{opponentName}</span>
            <span className="duel-result-score__value">
              {theyAbandoned ? '🏳️ Abandonné' : formatScore(theirScore)}
            </span>
          </div>
        </div>

        <button className="duel-result-btn" onClick={handleClose}>
          Retour au menu
        </button>
      </div>
    </div>
  );
}

export default DuelResult;