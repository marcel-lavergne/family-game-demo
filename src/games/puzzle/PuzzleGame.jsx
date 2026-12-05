import React, { useState, useEffect, useRef, useCallback } from 'react';
import { collection, addDoc, getDocs, doc, updateDoc, getDoc, query, where } from 'firebase/firestore';
import { db, demoExpiresAt, logFirestoreError } from '../../firebase';
import { ALL_PHOTOS } from '../../demo/familyData';
import { privateChatId, sendChatMessage } from '../../chatMessages';
import useDuelForfeit from '../useDuelForfeit';
import PuzzleDifficultyScreen from './PuzzleDifficultyScreen';
import Victory from '../../components/Victory';
import Header from '../../components/Header';
import './PuzzleGame.css';

const DIFFICULTY_CONFIG = {
  easy:   { cols: 3, rows: 3, label: 'Facile',    emoji: '😊', description: '9 pièces (3×3)' },
  normal: { cols: 4, rows: 4, label: 'Normal',     emoji: '🙂', description: '16 pièces (4×4)' },
  hard:   { cols: 5, rows: 5, label: 'Difficile',  emoji: '😤', description: '25 pièces (5×5)' },
  expert: { cols: 6, rows: 6, label: 'Expert',     emoji: '🔥', description: '36 pièces (6×6)' },
};

const SNAP_RATIO = 0.85;

// Temps enregistré en cas d'abandon d'un duel (le plus petit temps gagne).
const FORFEIT_SCORE = 999999;

function pickPhoto(photoPool) {
  return photoPool[Math.floor(Math.random() * photoPool.length)];
}

function formatTime(s) {
  const m = Math.floor(s / 60).toString().padStart(2, '0');
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

function buildPieces(cols, rows) {
  const pieces = [];
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++)
      pieces.push({ id: row * cols + col, col, row, placed: false, placedSlot: null, poolX: 0, poolY: 0 });
  return pieces.sort(() => Math.random() - 0.5);
}

function scatterPieces(pieces, canvasW, canvasH, boardL, boardT, boardW, boardH, pieceW, pieceH) {
  const pad   = 6;
  const stepX = pieceW + pad;
  const stepY = pieceH + pad;
  const slots = [];

  for (let y = pad; y + pieceH <= canvasH - pad; y += stepY) {
    for (let x = pad; x + pieceW <= canvasW - pad; x += stepX) {
      const inBoard =
        x + pieceW > boardL - pad &&
        x          < boardL + boardW + pad &&
        y + pieceH > boardT - pad &&
        y          < boardT + boardH + pad;
      if (!inBoard) slots.push({ x, y });
    }
  }

  const shuffled = slots.sort(() => Math.random() - 0.5);
  return pieces.map((p, i) => ({
    ...p,
    poolX: shuffled[i % Math.max(shuffled.length, 1)]?.x ?? pad,
    poolY: shuffled[i % Math.max(shuffled.length, 1)]?.y ?? pad,
  }));
}

function PuzzleGame({ player, onRefreshScores, onNavigate, pendingDuel }) {
  const [phase,       setPhase]        = useState('difficulty');
  const [level,        setLevel]        = useState(null);
  const [photo,        setPhoto]        = useState('');
  const [pieces,       setPieces]       = useState([]);
  const [time,         setTime]         = useState(0);
  const [gameWon,      setGameWon]      = useState(false);
  const [dragging,     setDragging]     = useState(null);
  const [layout,       setLayout]       = useState(null);
  const [imgSize,      setImgSize]      = useState(null);
  const [personalBest, setPersonalBest] = useState(null);
  

  const canvasRef      = useRef(null);
  const timerRef       = useRef(null);
  const piecesRef      = useRef(pieces);
  const layoutRef      = useRef(layout);
  const gameWonRef     = useRef(false);
  const draggingRef = useRef(null);

  useEffect(() => { piecesRef.current      = pieces;      }, [pieces]);
  useEffect(() => { layoutRef.current      = layout;      }, [layout]);
  useEffect(() => { gameWonRef.current     = gameWon;     }, [gameWon]);

  useDuelForfeit({ pendingDuel, uid: player.uid, finishedRef: gameWonRef, forfeitScore: FORFEIT_SCORE });

  useEffect(() => {
    if (!photo) return;
    const img = new Image();
    img.onload = () => setImgSize({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = photo;
  }, [photo]);

  const computeLayout = useCallback(() => {
    if (!canvasRef.current || !level) return;
    const cfg = DIFFICULTY_CONFIG[level.id];
    const { cols, rows } = cfg;
    const rect    = canvasRef.current.getBoundingClientRect();
    const canvasW = rect.width, canvasH = rect.height;
    // imgSize (state) plutôt qu'une ref : le layout est recalculé quand l'image a chargé.
    const imgRatio = imgSize ? imgSize.h / imgSize.w : 1;
    const pByW = Math.floor(canvasW * 0.72 / cols);
    const pByH = Math.floor((canvasH * 0.72 / rows) / imgRatio);
    const pieceW = Math.max(Math.min(pByW, pByH), 16);
    const pieceH = Math.max(Math.round(pieceW * imgRatio), 8);
    const boardW = pieceW * cols, boardH = pieceH * rows;
    const boardL = Math.round((canvasW - boardW) / 2);
    const boardT = Math.round((canvasH - boardH) / 2);
    const slotCenters = {};
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++)
        slotCenters[r * cols + c] = {
          cx: boardL + c * pieceW + pieceW / 2,
          cy: boardT + r * pieceH + pieceH / 2,
        };
    setLayout({ canvasW, canvasH, boardL, boardT, boardW, boardH, pieceW, pieceH, slotCenters });
    setPieces(prev => {
      const unplaced  = prev.filter(p => !p.placed);
      const scattered = scatterPieces(unplaced, canvasW, canvasH, boardL, boardT, boardW, boardH, pieceW, pieceH);
      const map       = Object.fromEntries(scattered.map(p => [p.id, p]));
      return prev.map(p => p.placed ? p : { ...p, poolX: map[p.id]?.poolX ?? p.poolX, poolY: map[p.id]?.poolY ?? p.poolY });
    });
  }, [level, imgSize]);

  useEffect(() => {
    if (!level) return;
    const t  = setTimeout(computeLayout, 40);
    const ro = new ResizeObserver(computeLayout);
    if (canvasRef.current) ro.observe(canvasRef.current);
    window.addEventListener('resize', computeLayout);
    return () => { clearTimeout(t); ro.disconnect(); window.removeEventListener('resize', computeLayout); };
  }, [level, computeLayout]);

  useEffect(() => {
    clearInterval(timerRef.current);
    if (phase === 'playing') timerRef.current = setInterval(() => setTime(t => t + 1), 1000);
    return () => clearInterval(timerRef.current);
  }, [phase]);

  const saveScore = useCallback(async (finalTime) => {
    gameWonRef.current = true;
    const niveau = level ? DIFFICULTY_CONFIG[level.id].label : 'Facile';
    try {
      if (!pendingDuel) {
        const prev = await getDocs(query(
          collection(db, 'scores'),
          where('uid',    '==', player.uid),
          where('jeu',    '==', 'puzzle'),
          where('niveau', '==', niveau)
        ));
        const prevTimes = prev.docs.map(d => d.data().time || 9999);
        setPersonalBest(prevTimes.length ? Math.min(...prevTimes) : null);
        await addDoc(collection(db, 'scores'), {
          uid: player.uid, pseudo: player.pseudo,
          jeu: 'puzzle', niveau, time: finalTime, score: finalTime,
          date: Date.now(), expiresAt: demoExpiresAt(),
        });
        onRefreshScores();
      } else {
        const myKey       = pendingDuel.challenger === player.uid ? 'challenger' : 'opponent';
        const opponentKey = myKey === 'challenger' ? 'opponent' : 'challenger';
        const duelRef     = doc(db, 'duels', pendingDuel.id);
        await updateDoc(duelRef, { [`scores.${myKey}`]: finalTime });
        const freshSnap = await getDoc(duelRef);
        const freshData = freshSnap.data();
        const oppScore  = freshData?.scores?.[opponentKey];
        if (oppScore !== null && oppScore !== undefined) {
          await updateDoc(duelRef, { status: 'finished', finishedAt: Date.now() });
          if (pendingDuel.mode === 'async') {
            await sendChatMessage(
              privateChatId(pendingDuel.challenger, pendingDuel.opponent),
              player,
              `🏁 Le duel 🧩 Puzzle est terminé ! Consulte l'historique pour le résultat.`,
              'duel_result'
            );
          }
        }
        onNavigate('duelWaiting', { ...pendingDuel, scores: { ...(freshData?.scores || {}), [myKey]: finalTime } });
      }
    } catch (err) {
      logFirestoreError('score puzzle')(err);
    }
  }, [level, pendingDuel, player, onRefreshScores, onNavigate]);

  // phase passe à 'won' dès la victoire : relancé chaque seconde par time, l'effet
  // ne peut pas enregistrer le score une deuxième fois.
  useEffect(() => {
    if (phase !== 'playing' || pieces.length === 0) return;
    if (pieces.every(p => p.placed && p.placedSlot === p.id)) {
      clearInterval(timerRef.current);
      setGameWon(true);
      setPhase('won');
      saveScore(time);
    }
  }, [phase, pieces, time, saveScore]);

  function onPointerDown(e, pieceId) {
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  const rect = canvasRef.current?.getBoundingClientRect();
  if (!rect) return;
  const cur = piecesRef.current.find(p => p.id === pieceId);
  if (!cur) return;
  const origSlot = cur.placed ? cur.placedSlot : null;
  if (cur.placed) {
    piecesRef.current = piecesRef.current.map(p =>
      p.id === pieceId ? { ...p, placed: false, placedSlot: null } : p
    );
    setPieces(piecesRef.current);
  }
  const d = { pieceId, curX: e.clientX - rect.left, curY: e.clientY - rect.top, pointerId: e.pointerId, origSlot };
  draggingRef.current = d;
  setDragging(d);
}

function onPointerMove(e) {
  if (!draggingRef.current || draggingRef.current.pointerId !== e.pointerId) return;
  e.preventDefault();
  const rect = canvasRef.current?.getBoundingClientRect();
  if (!rect) return;
  const d = { ...draggingRef.current, curX: e.clientX - rect.left, curY: e.clientY - rect.top };
  draggingRef.current = d;
  setDragging(d);
}

function onPointerUp(e) {
  if (!draggingRef.current || draggingRef.current.pointerId !== e.pointerId) return;
  e.preventDefault();
  const rect = canvasRef.current?.getBoundingClientRect();
  if (!rect) { draggingRef.current = null; setDragging(null); return; }

  const x   = e.clientX - rect.left;
  const y   = e.clientY - rect.top;
  const lyt = layoutRef.current;
  // draggingRef plutôt que dragging : l'état React peut avoir un rendu de retard sur les événements pointeur.
  const drag = draggingRef.current;
  const cur  = piecesRef.current.find(p => p.id === drag.pieceId);
  if (!cur || !lyt) { draggingRef.current = null; setDragging(null); return; }

  const { pieceW, pieceH, slotCenters, boardL, boardT, boardW, boardH, canvasW, canvasH } = lyt;
  const threshold = Math.min(pieceW, pieceH) * SNAP_RATIO;

  let nearestSlotId = null, nearestDist = Infinity;
  Object.entries(slotCenters).forEach(([slotId, center]) => {
    const dist = Math.hypot(x - center.cx, y - center.cy);
    if (dist < threshold && dist < nearestDist) {
      nearestDist = dist; nearestSlotId = Number(slotId);
    }
  });

  const occupant = nearestSlotId !== null
    ? piecesRef.current.find(p => p.id !== cur.id && p.placed && p.placedSlot === nearestSlotId)
    : null;

  let snapped = false;

  if (nearestSlotId !== null && !occupant) {
    snapped = true;
    piecesRef.current = piecesRef.current.map(p =>
      p.id === cur.id ? { ...p, placed: true, placedSlot: nearestSlotId } : p
    );
    setPieces(piecesRef.current);
  } else if (nearestSlotId !== null && occupant) {
    snapped = true;
    const curOrigSlot = drag.origSlot;
    piecesRef.current = piecesRef.current.map(p => {
      if (p.id === cur.id) return { ...p, placed: true, placedSlot: nearestSlotId };
      if (p.id === occupant.id) {
        if (curOrigSlot !== null) {
          return { ...p, placed: true, placedSlot: curOrigSlot };
        } else {
          return { ...p, placed: false, placedSlot: null, poolX: cur.poolX, poolY: cur.poolY };
        }
      }
      return p;
    });
    setPieces(piecesRef.current);
  }

  if (!snapped) {
    let nx = x - pieceW / 2, ny = y - pieceH / 2;
    nx = Math.max(0, Math.min(nx, canvasW - pieceW));
    ny = Math.max(0, Math.min(ny, canvasH - pieceH));
    const mg = 2;
    if (nx + pieceW > boardL - mg && nx < boardL + boardW + mg &&
        ny + pieceH > boardT - mg && ny < boardT + boardH + mg) {
      const dL = Math.abs(nx + pieceW - boardL), dR = Math.abs(nx - (boardL + boardW));
      const dT = Math.abs(ny + pieceH - boardT), dB = Math.abs(ny - (boardT + boardH));
      const mn = Math.min(dL, dR, dT, dB);
      if (mn === dL)      nx = boardL - pieceW - 3;
      else if (mn === dR) nx = boardL + boardW + 3;
      else if (mn === dT) ny = boardT - pieceH - 3;
      else                ny = boardT + boardH + 3;
      nx = Math.max(0, Math.min(nx, canvasW - pieceW));
      ny = Math.max(0, Math.min(ny, canvasH - pieceH));
    }
    piecesRef.current = piecesRef.current.map(p =>
      p.id === cur.id ? { ...p, poolX: nx, poolY: ny } : p
    );
    setPieces(piecesRef.current);
  }

  draggingRef.current = null;
  setDragging(null);
}

  function handleLevelSelect(selectedLevel) {
    const cfg = DIFFICULTY_CONFIG[selectedLevel.id];
    setLevel(selectedLevel); setPhoto(pickPhoto(ALL_PHOTOS));
    setPieces(buildPieces(cfg.cols, cfg.rows)); setTime(0);
    setGameWon(false); setImgSize(null);
    setPhase('playing');
  }

  function handleRestart() {
    clearInterval(timerRef.current);
    setPhase('difficulty'); setLevel(null); setPhoto(''); setPieces([]);
    setDragging(null); setTime(0); setGameWon(false);
    setImgSize(null);
  }

  if (phase === 'difficulty') return <PuzzleDifficultyScreen onSelect={handleLevelSelect} player={player.pseudo} />;

  const cfg            = DIFFICULTY_CONFIG[level?.id];
  const { cols, rows } = cfg || { cols: 3, rows: 3 };
  const pw             = layout?.pieceW || 50;
  const ph             = layout?.pieceH || 50;
  const placedCount    = pieces.filter(p => p.placed).length;

  return (
    <div className="puzzle-app">
      <Header
        player={player}
        levelId={level?.id}
        levelEmoji={cfg?.emoji}
        levelLabel={cfg?.label}
        onLevelClick={pendingDuel ? undefined : handleRestart}
        onNavigate={onNavigate}
      />
      <div className="puzzle-stats">
        <div className="stat"><span className="stat-label">Temps</span><span className="stat-value">{formatTime(time)}</span></div>
        <div className="stat"><span className="stat-label">Pièces</span><span className="stat-value">{placedCount}/{pieces.length}</span></div>
        <button className="restart-btn" onClick={pendingDuel ? () => onNavigate('hub') : handleRestart}>
          {pendingDuel ? '✕ Quitter' : 'Rejouer'}
        </button>
      </div>

      <div
        className="puzzle-canvas"
        ref={canvasRef}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ touchAction: 'none', cursor: dragging ? 'grabbing' : 'default' }}
      >
        {layout && (() => {
          const { boardL, boardT, boardW, boardH } = layout;
          return (
            <>
              <div className="puzzle-board" style={{ position: 'absolute', left: boardL, top: boardT, width: boardW, height: boardH }}>
                {pieces.map(p => (
                  <div key={p.id} className="puzzle-slot" style={{
                    position: 'absolute',
                    left:   (p.id % cols) * pw,
                    top:    Math.floor(p.id / cols) * ph,
                    width:  pw,
                    height: ph,
                  }} />
                ))}
                {pieces.filter(p => p.placed).map(p => {
                  const slotCol = p.placedSlot % cols;
                  const slotRow = Math.floor(p.placedSlot / cols);
                  return (
                    <div
                      key={p.id}
                      className="puzzle-piece puzzle-piece--placed"
                      onPointerDown={(e) => onPointerDown(e, p.id)}
                      style={{
                        position: 'absolute',
                        left:   slotCol * pw,
                        top:    slotRow * ph,
                        width:  pw,
                        height: ph,
                        backgroundImage:    `url(${photo})`,
                        backgroundSize:     `${cols * pw}px ${rows * ph}px`,
                        backgroundPosition: `-${p.col * pw}px -${p.row * ph}px`,
                        zIndex: 2, touchAction: 'none',
                      }}
                    />
                  );
                })}
                <div className="puzzle-board__border" style={{ width: boardW, height: boardH }} />
                {gameWon && <div className="puzzle-board__check">✓</div>}
              </div>

              {pieces.filter(p => !p.placed && dragging?.pieceId !== p.id).map(p => (
                <div
                  key={p.id}
                  className="puzzle-piece puzzle-piece--pool"
                  onPointerDown={(e) => onPointerDown(e, p.id)}
                  style={{
                    position: 'absolute',
                    left:   p.poolX,
                    top:    p.poolY,
                    width:  pw,
                    height: ph,
                    backgroundImage:    `url(${photo})`,
                    backgroundSize:     `${cols * pw}px ${rows * ph}px`,
                    backgroundPosition: `-${p.col * pw}px -${p.row * ph}px`,
                    zIndex: 3, touchAction: 'none',
                  }}
                />
              ))}

              {dragging && (() => {
                const p = pieces.find(pp => pp.id === dragging.pieceId);
                if (!p) return null;
                return (
                  <div
                    className="puzzle-piece puzzle-piece--ghost"
                    style={{
                      position: 'absolute',
                      left: dragging.curX - pw / 2,
                      top:  dragging.curY - ph / 2,
                      width:  pw,
                      height: ph,
                      backgroundImage:    `url(${photo})`,
                      backgroundSize:     `${cols * pw}px ${rows * ph}px`,
                      backgroundPosition: `-${p.col * pw}px -${p.row * ph}px`,
                      zIndex: 100, pointerEvents: 'none',
                      transform: 'scale(1.1)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                    }}
                  />
                );
              })()}
            </>
          );
        })()}
      </div>

      {gameWon && !pendingDuel && (
        <Victory
          time={time}
          score={time}
          level={cfg?.label}
          personalBest={personalBest}
          lowerIsBetter
          onRestart={handleRestart}
          onMenu={() => onNavigate('hub')}
          hideScore
        />
      )}
    </div>
  );
}

export default PuzzleGame;