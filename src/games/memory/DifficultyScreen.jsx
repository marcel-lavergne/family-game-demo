import React from 'react';
import './DifficultyScreen.css';

const NIVEAUX = [
  { id: 'easy',   label: 'Facile',    paires: 8,  emoji: '😊', description: '8 paires' },
  { id: 'normal', label: 'Normal',    paires: 12, emoji: '🙂', description: '12 paires' },
  { id: 'hard',   label: 'Difficile', paires: 16, emoji: '😤', description: '16 paires' },
  { id: 'expert', label: 'Expert',    paires: 30, emoji: '🔥', description: '30 paires' },
];

function DifficultyScreen({ onSelect, onBack, player }) {
  return (
    <div className="difficulty-overlay">
      <div className="difficulty-card">
        <h2>Choisis ton niveau</h2>
        <p className="difficulty-subtitle">Bonne chance {player} !</p>
        <div className="difficulty-grid">
          {NIVEAUX.map((niveau) => (
            <button
              key={niveau.id}
              className={`difficulty-btn ${niveau.id}`}
              onClick={() => onSelect(niveau)}
            >
              <span className="difficulty-emoji">{niveau.emoji}</span>
              <span className="difficulty-label">{niveau.label}</span>
              <span className="difficulty-desc">{niveau.description}</span>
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

export default DifficultyScreen;