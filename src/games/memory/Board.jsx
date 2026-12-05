import React from 'react';
import Card from './Card';

function Board({ cards, onCardClick, cols, size }) {
  return (
    <div
      className="board"
      style={{
        gridTemplateColumns: `repeat(${cols}, ${size}px)`,
        gap: '10px',
      }}
    >
      {cards.map((card) => (
        <Card key={card.id} card={card} onClick={onCardClick} size={size} />
      ))}
    </div>
  );
}

export default Board;