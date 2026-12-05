import React from 'react';
import './PuzzleDifficultyScreen.css';

const LEVELS = [
  { id: 'easy',   label: 'Facile',    emoji: '😊', description: '9 pièces (3×3)' },
  { id: 'normal', label: 'Normal',    emoji: '🙂', description: '16 pièces (4×4)' },
  { id: 'hard',   label: 'Difficile', emoji: '😤', description: '25 pièces (5×5)' },
  { id: 'expert', label: 'Expert',    emoji: '🔥', description: '36 pièces (6×6)' },
];

function PuzzleDifficultyScreen({ onSelect, onBack, player }) {
  return (
    <div className="puzzle-diff-overlay">
      <div className="puzzle-diff-card">
        <div className="puzzle-diff-icon">🧩</div>
        <h2>Puzzle</h2>
        <p className="puzzle-diff-subtitle">Bonne chance {player} !</p>
        <p className="puzzle-diff-hint">Reconstitue la photo en plaçant les pièces dans les bons emplacements</p>
        <div className="puzzle-diff-grid">
          {LEVELS.map((level) => (
            <button
              key={level.id}
              className={`puzzle-diff-btn ${level.id}`}
              onClick={() => onSelect(level)}
            >
              <span className="puzzle-diff-emoji">{level.emoji}</span>
              <span className="puzzle-diff-label">{level.label}</span>
              <span className="puzzle-diff-desc">{level.description}</span>
            </button>
          ))}
        </div>
        {onBack && (
          <button
            onClick={onBack}
            style={{
              marginTop: 16, background: 'none', border: 'none',
              color: '#aaa', fontSize: 14, cursor: 'pointer',
              padding: '8px 16px', borderRadius: 8,
            }}
          >
            ← Retour
          </button>
        )}
      </div>
    </div>
  );
}

export default PuzzleDifficultyScreen;