import React from 'react';
import './GameHub.css';

const GAMES = [
  { id: 'memory',    title: 'Memory',     emoji: '🃏', description: 'Retrouve les paires de photos',   gradient: 'linear-gradient(135deg, #11998e, #38ef7d)' },
  { id: 'puzzle',    title: 'Puzzle',     emoji: '🧩', description: 'Reconstitue une photo en pièces', gradient: 'linear-gradient(135deg, #4facfe, #00f2fe)' },
  { id: 'blindtest', title: 'Blind Test', emoji: '📸', description: 'Reconnais la famille flouée',     gradient: 'linear-gradient(135deg, #f953c6, #b91d73)' },
];

function GameHub({ player, playerPhoto, chatOpen, chatUnread, pendingDuelsCount, onChatToggle, onSelect, onNavigate }) {
  return (
    <div className="hub-overlay">
      <div className="hub-card">

        <div className="hub-welcome">
          {playerPhoto
            ? <img src={playerPhoto} alt={player.pseudo} className="hub-avatar-img" />
            : <span className="hub-avatar">👤</span>
          }
          <span className="hub-player" onClick={() => onNavigate('profil')}>{player.pseudo}</span>
        </div>

        <h2 className="hub-title">Family Game</h2>
        <p className="hub-subtitle">A quel jeu veux-tu jouer ?</p>

        <div className="hub-games">
          {GAMES.map(game => (
            <button
              key={game.id}
              className="hub-game-btn"
              style={{ background: game.gradient }}
              onClick={() => onSelect(game.id)}
            >
              <span className="hub-game-emoji">{game.emoji}</span>
              <div>
                <span className="hub-game-title">{game.title}</span>
                <span className="hub-game-desc">{game.description}</span>
              </div>
            </button>
          ))}
        </div>

        {/* Sur mobile, ces actions sont dans la barre de navigation du bas. */}
        <div className="hub-actions hub-actions--desktop">
          <button className="hub-action-btn" onClick={() => onNavigate('scores')}>
            🏆 Scores
          </button>
          <button className="hub-action-btn hub-action-btn--badge" onClick={() => onNavigate('duels')}>
            📋 Historique
            {pendingDuelsCount > 0 && (
              <span className="hub-action-badge">{pendingDuelsCount}</span>
            )}
          </button>
        </div>
      </div>

      <nav className="bottom-nav">
        <button className="bottom-nav__item bottom-nav__item--active" onClick={() => onNavigate('hub')}>
          <span className="bottom-nav__icon">🎮</span>
          <span className="bottom-nav__label">Jeux</span>
        </button>

        <button className="bottom-nav__item" onClick={() => onNavigate('scores')}>
          <span className="bottom-nav__icon">🏆</span>
          <span className="bottom-nav__label">Scores</span>
        </button>

        <button className="bottom-nav__item bottom-nav__item--badge-wrap" onClick={() => onNavigate('duels')}>
          <span className="bottom-nav__icon">📋</span>
          <span className="bottom-nav__label">Historique</span>
          {pendingDuelsCount > 0 && (
            <span className="bottom-nav__badge">{pendingDuelsCount}</span>
          )}
        </button>

        <button
          className={`bottom-nav__item ${chatOpen ? 'bottom-nav__item--active' : ''}`}
          onClick={onChatToggle}
        >
          <span className="bottom-nav__icon-wrap">
            <svg width="22" height="22" viewBox="0 0 32 32" fill="none">
              <path d="M6 8C6 6.9 6.9 6 8 6H24C25.1 6 26 6.9 26 8V18C26 19.1 25.1 20 24 20H18L14 26V20H8C6.9 20 6 19.1 6 18V8Z" fill="white"/>
              <rect x="10" y="12" width="12" height="2" rx="1" fill="#11998e"/>
              <rect x="10" y="9"  width="8"  height="2" rx="1" fill="#11998e" opacity="0.5"/>
            </svg>
            {chatUnread > 0 && (
              <span className="bottom-nav__badge">{chatUnread > 99 ? '99+' : chatUnread}</span>
            )}
          </span>
          <span className="bottom-nav__label">Chat</span>
        </button>

        <button className="bottom-nav__item" onClick={() => onNavigate('profil')}>
          {playerPhoto
            ? <img src={playerPhoto} alt={player.pseudo} className="bottom-nav__avatar" />
            : <span className="bottom-nav__icon">👤</span>
          }
          <span className="bottom-nav__label">Profil</span>
        </button>
      </nav>
    </div>
  );
}

export default GameHub;