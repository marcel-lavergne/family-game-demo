import React, { useState, useEffect, useRef, useCallback, useId } from 'react';
import { collection, addDoc, getDocs, doc, updateDoc, getDoc, query, where } from 'firebase/firestore';
import { db, demoExpiresAt, logFirestoreError } from '../../firebase';
import { ALL_PHOTOS } from '../../demo/familyData';
import { privateChatId, sendChatMessage } from '../../chatMessages';
import useDuelForfeit from '../useDuelForfeit';
import PuzzleDifficultyScreen from './PuzzleDifficultyScreen';
import {
  calculerDisposition, disperserPieces, repousserHorsDuPlateau, caseLibreLaPlusProche, placerSansEmpiler,
  MARGE_TENON, margesDe,
} from './disposition';
import { tirerFormes, PLAT, TENON } from './formes';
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

// Le contour d'une pièce (chemin SVG), dans sa boîte : la pièce (largeur × hauteur) agrandie de marge
// de chaque côté, coin de la pièce en (marge, marge). forme : { haut, droite, bas, gauche } de formes.js.
// Un tenon dépasse de marge hors de la pièce, un creux entre de marge dans la pièce, un plat reste droit.
// Le tenon et le creux sont la même courbe, symétrique : retournée le long du côté commun, la courbe du
// tenon d'une pièce est exactement celle du creux de sa voisine, et les deux s'emboîtent sans trou.
// Courbe en unités de marge : d le long du côté depuis son milieu, h vers l'extérieur (0 sur le côté).
const COURBE = [
  [[-0.15, 0.2], [-0.6, 0.55], [-0.45, 0.8]],
  [[-0.35, 0.95], [-0.2, 1], [0, 1]],
  [[0.2, 1], [0.35, 0.95], [0.45, 0.8]],
  [[0.6, 0.55], [0.15, 0.2], [0.35, 0]],
];
const nombre = (v) => String(Math.round(v * 100) / 100);

function cheminCote(type, [ax, ay], [bx, by], [nx, ny], marge) {
  const fin = `L${nombre(bx)} ${nombre(by)}`;
  if (type === PLAT || !marge) return fin;
  const long = Math.hypot(bx - ax, by - ay);
  const [tx, ty] = [(bx - ax) / long, (by - ay) / long];
  const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
  const sens = type === TENON ? 1 : -1;
  const point = ([d, h]) => {
    const x = mx + d * marge * tx + sens * h * marge * nx;
    const y = my + d * marge * ty + sens * h * marge * ny;
    return `${nombre(x)} ${nombre(y)}`;
  };
  return [`L${point([-0.35, 0])}`, ...COURBE.map((c) => `C${c.map(point).join(' ')}`), fin].join(' ');
}

export function cheminPiece(forme, largeur, hauteur, marge) {
  const [g, h, d, b] = [marge, marge, marge + largeur, marge + hauteur];
  // Dans le sens des aiguilles d'une montre, chaque côté avec sa normale vers l'extérieur.
  return [
    `M${nombre(g)} ${nombre(h)}`,
    cheminCote(forme.haut,   [g, h], [d, h], [0, -1], marge),
    cheminCote(forme.droite, [d, h], [d, b], [1, 0], marge),
    cheminCote(forme.bas,    [d, b], [g, b], [0, 1], marge),
    cheminCote(forme.gauche, [g, b], [g, h], [-1, 0], marge),
    'Z',
  ].join(' ');
}

const SANS_FORME = { haut: PLAT, droite: PLAT, bas: PLAT, gauche: PLAT };
// Les côtés à tenon d'une forme (ceux qui dépassent de la pièce).
const tenonsDe = (forme = SANS_FORME) => ({
  haut: forme.haut === TENON, droite: forme.droite === TENON, bas: forme.bas === TENON, gauche: forme.gauche === TENON,
});

// Le dessin d'une pièce : sa boîte agrandie de marge de chaque côté (le div de la pièce garde la taille et
// la place de la pièce elle-même), l'image décalée d'autant et découpée par le contour (clipPath).
// Seule l'image découpée reçoit le pointeur (PuzzleGame.css) : un clic dans un creux va à la voisine.
function DessinPiece({ idClip, piece, forme, photo, cols, rows, pw, ph, marge }) {
  const chemin = cheminPiece(forme, pw, ph, marge);
  return (
    <svg
      className="puzzle-piece__dessin"
      data-testid="dessin-piece"
      width={pw + 2 * marge}
      height={ph + 2 * marge}
      style={{ left: -marge, top: -marge }}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={idClip} data-testid="decoupe"><path d={chemin} data-testid="chemin-decoupe" /></clipPath>
      </defs>
      <image
        className="puzzle-piece__image"
        data-testid="image-piece"
        href={photo}
        x={marge - piece.col * pw}
        y={marge - piece.row * ph}
        width={cols * pw}
        height={rows * ph}
        preserveAspectRatio="none"
        clipPath={`url(#${idClip})`}
      />
      <path className="puzzle-piece__contour" data-testid="contour-piece" d={chemin} />
    </svg>
  );
}

function buildPieces(cols, rows) {
  const pieces = [];
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++)
      pieces.push({ id: row * cols + col, col, row, placed: false, placedSlot: null, poolX: 0, poolY: 0 });
  return pieces.sort(() => Math.random() - 0.5);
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
  const [formes,       setFormes]       = useState([]); // tirées une fois par partie (formes.js)


  const canvasRef      = useRef(null);
  const timerRef       = useRef(null);
  const piecesRef      = useRef(pieces);
  const formesRef      = useRef(formes);
  const layoutRef      = useRef(layout);
  const gameWonRef     = useRef(false);
  const draggingRef = useRef(null);
  const finirEcoute = useRef(null); // retire les écouteurs du glisser en cours (voir onPointerDown)
  const idJeu       = useId();

  useEffect(() => { piecesRef.current      = pieces;      }, [pieces]);
  useEffect(() => { formesRef.current      = formes;      }, [formes]);
  useEffect(() => { layoutRef.current      = layout;      }, [layout]);
  useEffect(() => { gameWonRef.current     = gameWon;     }, [gameWon]);

  useEffect(() => () => finirEcoute.current?.(), []);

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
    // Une case de départ par pièce, placées ou non : la taille ne change pas au fil de la partie.
    // Les cases du bac réservent la place des tenons (MARGE_TENON) : aucune pièce n'en recouvre une autre.
    // Quand la place manque, chaque pièce ne la réserve que du côté de ses tenons, et a sa case à elle (parPiece),
    // dans l'ordre des pièces : celui de piecesRef, qui ne change pas pendant la partie.
    const ordre  = piecesRef.current.map(p => p.id);
    const tenons = formesRef.current.length ? ordre.map(id => tenonsDe(formesRef.current[id])) : null;
    const disposition = calculerDisposition({
      largeur: canvasW, hauteur: canvasH, cols, rows, ratioImage: imgRatio, margeTenon: MARGE_TENON, tenons,
    });
    const { boardL, boardT, boardW, boardH, pieceW, pieceH, marge, slotCenters, cases, parPiece } = disposition;
    setLayout({ canvasW, canvasH, boardL, boardT, boardW, boardH, pieceW, pieceH, marge, slotCenters, cases });
    const caseDe = Object.fromEntries(ordre.map((id, i) => [id, cases[i]]));
    setPieces(prev => {
      const unplaced  = prev.filter(p => !p.placed);
      const scattered = parPiece
        ? unplaced.map(p => ({ ...p, poolX: caseDe[p.id]?.x ?? p.poolX, poolY: caseDe[p.id]?.y ?? p.poolY }))
        : disperserPieces(unplaced, cases);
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
  // Écouté sur window, et pas sur le canevas : la pièce saisie est retirée du bac pendant le glisser,
  // elle perd donc la capture du pointeur, et un lâcher hors du canevas (sur l'en-tête) serait perdu.
  finirEcoute.current?.();
  const move = (ev) => onPointerMove(ev);
  const up   = (ev) => onPointerUp(ev);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  // Onglet ou fenêtre quittés en plein glisser : le pointerup n'arrivera pas (souris relâchée ailleurs).
  const cache = () => { if (document.hidden) annulerGlisser(); };
  window.addEventListener('blur', annulerGlisser);
  document.addEventListener('visibilitychange', cache);
  finirEcoute.current = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    window.removeEventListener('blur', annulerGlisser);
    document.removeEventListener('visibilitychange', cache);
    finirEcoute.current = null;
  };
}

// La pièce du glisser retourne à sa place d'avant : sa case du plateau si elle était posée, sinon sa place
// dans le bac (poolX et poolY n'ont pas changé pendant le glisser).
function remettreEnPlace(drag) {
  if (drag.origSlot === null) return;
  piecesRef.current = piecesRef.current.map(p =>
    p.id === drag.pieceId ? { ...p, placed: true, placedSlot: drag.origSlot } : p
  );
  setPieces(piecesRef.current);
}

function annulerGlisser() {
  if (!draggingRef.current) return;
  remettreEnPlace(draggingRef.current);
  finirGlisser();
}

function finirGlisser() {
  finirEcoute.current?.();
  draggingRef.current = null;
  setDragging(null);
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
  if (!rect) { finirGlisser(); return; }

  const x   = e.clientX - rect.left;
  const y   = e.clientY - rect.top;
  const lyt = layoutRef.current;
  // draggingRef plutôt que dragging : l'état React peut avoir un rendu de retard sur les événements pointeur.
  const drag = draggingRef.current;
  const cur  = piecesRef.current.find(p => p.id === drag.pieceId);
  if (!cur || !lyt) { finirGlisser(); return; }

  const { pieceW, pieceH, marge = 0, slotCenters } = lyt;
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
    // Les autres pièces du bac : la pièce lâchée ne doit pas s'empiler sur l'une d'elles.
    // Chaque pièce avec ses marges : celle des côtés à tenon seulement.
    const margesPiece = (id) => margesDe(tenonsDe(formesRef.current[id]), marge);
    const autres = piecesRef.current.filter(p => !p.placed && p.id !== cur.id)
      .map(p => ({ x: p.poolX, y: p.poolY, marges: margesPiece(p.id) }));
    const siennes = margesPiece(cur.id);
    const dehors = x < 0 || y < 0 || x > lyt.canvasW || y > lyt.canvasH;
    const repoussee = repousserHorsDuPlateau(x - pieceW / 2, y - pieceH / 2, lyt, siennes);
    const cible = dehors
      // Lâchée hors du canevas (sur l'en-tête, par exemple) : elle revient sur la case libre la plus proche.
      ? caseLibreLaPlusProche(x - pieceW / 2, y - pieceH / 2, lyt.cases, autres, pieceW, pieceH, siennes, lyt)
      : placerSansEmpiler(repoussee.x, repoussee.y, autres, lyt, siennes);
    if (cible) {
      piecesRef.current = piecesRef.current.map(p =>
        p.id === cur.id ? { ...p, poolX: cible.x, poolY: cible.y } : p
      );
      setPieces(piecesRef.current);
    } else {
      remettreEnPlace(drag); // aucune place sans recouvrement : elle retourne d'où elle vient
    }
  }

  finirGlisser();
}

  function handleLevelSelect(selectedLevel) {
    const cfg = DIFFICULTY_CONFIG[selectedLevel.id];
    setLevel(selectedLevel); setPhoto(pickPhoto(ALL_PHOTOS));
    setPieces(buildPieces(cfg.cols, cfg.rows)); setTime(0);
    // Math.random, même en duel : chaque joueur tire déjà sa photo au hasard (pickPhoto), les deux ne voient
    // donc pas le même puzzle. Rien n'est stocké : les données du duel ne changent pas.
    setFormes(tirerFormes(cfg.cols, cfg.rows, Math.random));
    setGameWon(false); setImgSize(null);
    setPhase('playing');
  }

  function handleRestart() {
    clearInterval(timerRef.current);
    setPhase('difficulty'); setLevel(null); setPhoto(''); setPieces([]); setFormes([]);
    finirGlisser(); setTime(0); setGameWon(false);
    setImgSize(null);
  }

  if (phase === 'difficulty') return <PuzzleDifficultyScreen onSelect={handleLevelSelect} player={player.pseudo} />;

  const cfg            = DIFFICULTY_CONFIG[level?.id];
  const { cols, rows } = cfg || { cols: 3, rows: 3 };
  const pw             = layout?.pieceW || 50;
  const ph             = layout?.pieceH || 50;
  const marge          = layout?.marge ?? 0;
  // ids des découpes uniques par instance du jeu (useId), sans les caractères qui gênent url(#…).
  const prefixeClip    = idJeu.replace(/[^\w-]/g, '');
  const dessin         = (p, idClip) => (
    <DessinPiece idClip={idClip} piece={p} forme={formes[p.id] ?? SANS_FORME}
      photo={photo} cols={cols} rows={rows} pw={pw} ph={ph} marge={marge} />
  );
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
        style={{ touchAction: 'none', cursor: dragging ? 'grabbing' : 'default' }}
      >
        {layout && (() => {
          const { boardL, boardT, boardW, boardH } = layout;
          return (
            <>
              <div className="puzzle-board" data-testid="plateau" style={{ position: 'absolute', left: boardL, top: boardT, width: boardW, height: boardH }}>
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
                      data-testid="piece-posee"
                      data-piece={p.id}
                      onPointerDown={(e) => onPointerDown(e, p.id)}
                      style={{
                        position: 'absolute',
                        left:   slotCol * pw,
                        top:    slotRow * ph,
                        width:  pw,
                        height: ph,
                        zIndex: 2, touchAction: 'none',
                      }}
                    >
                      {dessin(p, `puzzle-forme-${prefixeClip}-${p.id}`)}
                    </div>
                  );
                })}
                <div className="puzzle-board__border" style={{ width: boardW, height: boardH }} />
                {gameWon && <div className="puzzle-board__check">✓</div>}
              </div>

              {pieces.filter(p => !p.placed && dragging?.pieceId !== p.id).map(p => (
                <div
                  key={p.id}
                  className="puzzle-piece puzzle-piece--pool"
                  data-testid="piece-bac"
                  data-piece={p.id}
                  onPointerDown={(e) => onPointerDown(e, p.id)}
                  style={{
                    position: 'absolute',
                    left:   p.poolX,
                    top:    p.poolY,
                    width:  pw,
                    height: ph,
                    zIndex: 3, touchAction: 'none',
                  }}
                >
                  {dessin(p, `puzzle-forme-${prefixeClip}-${p.id}`)}
                </div>
              ))}

              {dragging && (() => {
                const p = pieces.find(pp => pp.id === dragging.pieceId);
                if (!p) return null;
                return (
                  <div
                    className="puzzle-piece puzzle-piece--ghost"
                    data-testid="fantome"
                    data-piece={p.id}
                    style={{
                      position: 'absolute',
                      left: dragging.curX - pw / 2,
                      top:  dragging.curY - ph / 2,
                      width:  pw,
                      height: ph,
                      zIndex: 100, pointerEvents: 'none',
                      transform: 'scale(1.1)',
                    }}
                  >
                    {dessin(p, `puzzle-forme-${prefixeClip}-fantome`)}
                  </div>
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