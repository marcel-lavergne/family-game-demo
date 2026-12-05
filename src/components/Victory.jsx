import React, { useEffect, useRef } from 'react';
import './Victory.css';

function randomBetween(a, b) { return a + Math.random() * (b - a); }

const COLORS = ['#4a90e2', '#2ecc71', '#e74c3c', '#f39c12', '#9b59b6', '#1abc9c'];

function createConfetti(canvas) {
  const pieces = [];
  for (let i = 0; i < 150; i++) {
    pieces.push({
      x: randomBetween(0, canvas.width), y: randomBetween(-200, 0),
      size: randomBetween(7, 14), color: COLORS[Math.floor(Math.random() * COLORS.length)],
      speedY: randomBetween(2, 5), speedX: randomBetween(-1.5, 1.5),
      rotation: randomBetween(0, 360), rotationSpeed: randomBetween(-3, 3),
    });
  }
  return pieces;
}

function Victory({ moves, time, score, level, onRestart, onMenu, hideScore = false, personalBest = null, lowerIsBetter = false }) {
  const canvasRef = useRef(null);
  const animRef   = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx    = canvas.getContext('2d');
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    let pieces    = createConfetti(canvas);
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
        p.y += p.speedY; p.x += p.speedX; p.rotation += p.rotationSpeed;
        if (p.y > canvas.height) {
          p.y = randomBetween(-100, 0);
          p.x = randomBetween(0, canvas.width);
        }
      });
      animRef.current = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(animRef.current);
  }, []);

  const minutes = Math.floor(time / 60).toString().padStart(2, '0');
  const seconds = (time % 60).toString().padStart(2, '0');

  const currentValue = lowerIsBetter ? time : score;
  const isFirstGame  = personalBest === null;
  const isNewRecord  = isFirstGame || (lowerIsBetter ? currentValue < personalBest : currentValue > personalBest);

  function formatVal(val) {
    if (lowerIsBetter) {
      const m = Math.floor(val / 60).toString().padStart(2, '0');
      const s = (val % 60).toString().padStart(2, '0');
      return `${m}:${s}`;
    }
    return `${val} pts`;
  }

  return (
    <div className="victory-overlay">
      <canvas ref={canvasRef} className="confetti-canvas" />
      <div className="victory-card">
        <div className="victory-emoji">🎉</div>
        <h2>Bravo !</h2>
        <p className="victory-subtitle">
          {hideScore ? 'Puzzle terminé !' : 'Tu as trouvé toutes les paires !'}
        </p>

        <div className="victory-stats">
          {!hideScore && (
            <div className="victory-stat">
              <span className="victory-stat-label">Score</span>
              <span className="victory-stat-value">{score}</span>
            </div>
          )}
          {!hideScore && (
            <div className="victory-stat">
              <span className="victory-stat-label">Coups</span>
              <span className="victory-stat-value">{moves}</span>
            </div>
          )}
          <div className="victory-stat">
            <span className="victory-stat-label">Temps</span>
            <span className="victory-stat-value">{minutes}:{seconds}</span>
          </div>
          <div className="victory-stat">
            <span className="victory-stat-label">Niveau</span>
            <span className="victory-stat-value" style={{ fontSize: '1.4rem' }}>{level}</span>
          </div>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          margin: '14px 0 4px',
          padding: '11px 20px',
          borderRadius: '14px',
          background: isNewRecord
            ? 'linear-gradient(135deg, #f7971e, #ffd200)'
            : 'linear-gradient(135deg, #f7971e22, #ffd20033)',
          border: isNewRecord
            ? 'none'
            : '1.5px solid #ffd20066',
        }}>
          <span style={{ fontSize: '18px', lineHeight: 1 }}>
            {isNewRecord ? '👑' : '🏅'}
          </span>
          <span style={{
            fontSize: '14px',
            fontWeight: '700',
            color: isNewRecord ? '#7a3800' : '#b8860b',
          }}>
            {isFirstGame
              ? 'Première partie — c\'est ton record !'
              : isNewRecord
                ? 'Nouveau record !'
                : `Ton record : ${formatVal(personalBest)}`
            }
          </span>
        </div>

        <div className="victory-actions">
          <button className="victory-btn" onClick={onRestart}>🔄 Rejouer</button>
          {onMenu && (
            <button className="victory-btn victory-btn--secondary" onClick={onMenu}>🏠 Menu</button>
          )}
        </div>
      </div>
    </div>
  );
}

export default Victory;