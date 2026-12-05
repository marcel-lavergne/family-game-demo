import React, { forwardRef } from 'react';
import './Header.css';

const Header = forwardRef(function Header(
  { player, playerPhoto, levelId, levelEmoji, levelLabel, onLevelClick, onNavigate },
  ref
) {
  return (
    <div className="app-header" ref={ref}>
      <div className="app-header__left">
        <button className="app-header__btn app-header__home" onClick={() => onNavigate('hub')}>
          🏠
        </button>
        {levelLabel && (
          <span
            className={`app-header__level ${levelId}`}
            onClick={onLevelClick}
            style={{ cursor: onLevelClick ? 'pointer' : 'default' }}
          >
            {levelEmoji} {levelLabel}
          </span>
        )}
      </div>
      <div className="app-header__right">
        <span className="app-header__player" onClick={() => onNavigate('profil')}>
          {playerPhoto ? (
            <img src={playerPhoto} alt={player.pseudo} className="app-header__avatar" />
          ) : (
            '👤'
          )}
          {player.pseudo}
        </span>
        <button className="app-header__btn" onClick={() => onNavigate('scores')}>🏆 Scores</button>
      </div>
    </div>
  );
});

export default Header;
