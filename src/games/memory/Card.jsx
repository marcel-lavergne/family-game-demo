import React from 'react';

function Card({ card, onClick, size }) {
  return (
    <div
      className={`card ${card.isFlipped ? 'flipped' : ''} ${card.isMatched ? 'matched' : ''} ${card.isNoMatch ? 'no-match' : ''} ${card.isBonus ? 'bonus' : ''}`}
      style={{ width: `${size}px`, height: `${size}px` }}
      onClick={() => onClick(card)}
    >
      <div className="card-inner">
        <div className="card-front"></div>
        <div className="card-back">
       {card.isBonus ? (
  <div className="bonus-face">
    <svg width="70%" height="70%" viewBox="0 0 76 76">
      <rect x="6" y="32" width="16" height="20" rx="3" fill="white" opacity="0.15" stroke="white" strokeWidth="1.2" strokeDasharray="3 2"/>
      <rect x="24" y="28" width="16" height="20" rx="3" fill="white" opacity="0.35" stroke="white" strokeWidth="1.2" strokeDasharray="3 2"/>
      <rect x="42" y="24" width="16" height="20" rx="3" fill="white" opacity="0.65" stroke="white" strokeWidth="1.5"/>
      <rect x="54" y="20" width="16" height="20" rx="3" fill="white" opacity="0.95" stroke="white" strokeWidth="1.5"/>
      <text x="62" y="34" textAnchor="middle" fontSize="11" fontWeight="800" fill="#1a1a2e" fontFamily="sans-serif">↑</text>
      <circle cx="14" cy="60" r="3" fill="white" opacity="0.3"/>
      <circle cx="32" cy="60" r="3" fill="white" opacity="0.5"/>
      <circle cx="50" cy="60" r="3" fill="white" opacity="0.75"/>
      <circle cx="62" cy="60" r="3" fill="white" opacity="0.95"/>
    </svg>
  </div>
) : (
  <img src={card.image} alt="carte" />
)}
        </div>
      </div>
    </div>
  );
}

export default Card;