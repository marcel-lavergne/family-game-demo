import React, { useState, useEffect, useRef, useCallback } from 'react';
import { collection, addDoc, doc, updateDoc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db, demoExpiresAt, logFirestoreError } from '../../firebase';
import { ALL_PHOTOS } from '../../demo/familyData';
import { privateChatId, sendChatMessage } from '../../chatMessages';
import useDuelForfeit from '../useDuelForfeit';
import Board from './Board';
import DifficultyScreen from './DifficultyScreen';
import Victory from '../../components/Victory';
import Header from '../../components/Header';
import './Memory.css';

const BONUS_CARD = 'BONUS';

const MULTIPLIERS = {
  easy:   1,
  normal: 1.5,
  hard:   3,
  expert: 4,
};

const NIVEAUX = [
  { id: 'easy',   label: 'Facile',    paires: 8,  emoji: '😊' },
  { id: 'normal', label: 'Normal',    paires: 12, emoji: '🙂' },
  { id: 'hard',   label: 'Difficile', paires: 16, emoji: '😤' },
  { id: 'expert', label: 'Expert',    paires: 30, emoji: '🔥' },
];

function createCards(pairCount, hasBonus, photoPool) {
  const photoPairCount = hasBonus ? pairCount - 1 : pairCount;
  const photos = [...photoPool].sort(() => Math.random() - 0.5).slice(0, photoPairCount);
  const pairs  = [...photos, ...photos].map((photo, index) => ({
    id: index, image: photo, isFlipped: false, isMatched: false, isBonus: false,
  }));
  if (hasBonus) {
    pairs.push(
      { id: pairs.length,     image: BONUS_CARD, isFlipped: false, isMatched: false, isBonus: true },
      { id: pairs.length + 1, image: BONUS_CARD, isFlipped: false, isMatched: false, isBonus: true },
    );
  }
  return pairs.sort(() => Math.random() - 0.5);
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function getLayout(pairCount, availableH) {
  const screenW    = window.innerWidth;
  const totalCards = pairCount * 2;
  const paddingH   = 20;
  const gap        = 10;
  const allConfigs = [];
  if (pairCount <= 8)   { allConfigs.push({ cols: 4 }, { cols: 8 }); }
  if (pairCount === 12) { allConfigs.push({ cols: 4 }, { cols: 6 }, { cols: 8 }); }
  if (pairCount === 16) { allConfigs.push({ cols: 4 }, { cols: 8 }); }
  if (pairCount === 30) { allConfigs.push({ cols: 6 }, { cols: 10 }, { cols: 15 }); }
  let best = null;
  allConfigs.forEach(({ cols }) => {
    const rows    = Math.ceil(totalCards / cols);
    const sizeByH = availableH ? Math.floor((availableH - (rows - 1) * gap) / rows) : 100;
    const sizeByW = Math.floor((screenW - paddingH - (cols - 1) * gap) / cols);
    const size    = Math.min(sizeByH, sizeByW, 160) - 4;
    if (!best || size > best.size) best = { cols, rows, size };
  });
  return best;
}

// Score enregistré en cas d'abandon d'un duel (le plus haut score gagne).
const FORFEIT_SCORE = 0;

function Memory({ player, onRefreshScores, onNavigate, pendingDuel }) {
  const [level, setLevel]               = useState(null);
  const [cards, setCards]               = useState([]);
  const [selected, setSelected]         = useState([]);
  const [locked, setLocked]             = useState(false);
  const [moves, setMoves]               = useState(0);
  const [time, setTime]                 = useState(0);
  const [score, setScore]               = useState(0);
  const [combo, setCombo]               = useState(0);
  const [gameStarted, setGameStarted]   = useState(false);
  const [gameWon, setGameWon]           = useState(false);
  const [phase, setPhase]               = useState('difficulty');
  const [countdown, setCountdown]       = useState(null);
  const [bonusUsed, setBonusUsed]       = useState(false);
  const [availableHeight, setAvailableHeight] = useState(null);
  const [personalBest, setPersonalBest] = useState(null);

  const timerRef             = useRef(null);
  const previewRef           = useRef(null);
  const countdownIntervalRef = useRef(null);
  const headerRef            = useRef(null);
  const statsRef             = useRef(null);
  const bannerRef            = useRef(null);
  const scoreSavedRef        = useRef(false);
  const timeRef              = useRef(0);

  const myKey = pendingDuel?.challenger === player.uid ? 'challenger' : 'opponent';

  useDuelForfeit({ pendingDuel, uid: player.uid, finishedRef: scoreSavedRef, forfeitScore: FORFEIT_SCORE });

  useEffect(() => {
    if (!pendingDuel) return;
    const duelLevel = NIVEAUX.find(
      (n) => n.id === pendingDuel.level || n.label === pendingDuel.level
    );
    if (!duelLevel) return;
    clearInterval(timerRef.current);
    clearTimeout(previewRef.current);
    clearInterval(countdownIntervalRef.current);
    setSelected([]); setLocked(false); setMoves(0); setTime(0);
    setScore(0); setCombo(0); setGameStarted(false); setGameWon(false);
    setCountdown(null); setBonusUsed(false);
    scoreSavedRef.current = false;
    const hasBonus = duelLevel.id === 'hard' || duelLevel.id === 'expert';
    setLevel(duelLevel);
    setCards(createCards(duelLevel.paires, hasBonus, ALL_PHOTOS));
    setPhase('ready');
  }, [pendingDuel]);

  useEffect(() => { timeRef.current = time; }, [time]);

  // Recopie la partie dans le duel pour que l'adversaire puisse la regarder en direct.
  // time est lu par une ref : en dépendance, il provoquerait une écriture Firestore par seconde.
  useEffect(() => {
    if (!pendingDuel || !gameStarted || cards.length === 0) return;

    const totalPairs   = level?.paires || 8;
    const matchedCount = Math.floor(cards.filter((c) => c.isMatched && !c.isBonus).length / 2);

    let specCols = 4;
    if (totalPairs === 30) specCols = 6;

    const boardCards = cards.map((c) => ({
      id:        c.id,
      image:     c.isMatched ? c.image : null,
      isFlipped: c.isFlipped,
      isMatched: c.isMatched,
      isBonus:   c.isBonus,
    }));

    updateDoc(doc(db, 'duels', pendingDuel.id), {
      [`spectator.${myKey}`]: {
        boardCards,
        matchedPairs: matchedCount,
        totalPairs,
        cols:         specCols,
        score,
        moves,
        time:         timeRef.current,
        finished:     gameWon,
      },
    }).catch(logFirestoreError('spectateur memory'));
  }, [pendingDuel, gameStarted, cards, level, myKey, score, moves, gameWon]);

  useEffect(() => {
    function measure() {
      requestAnimationFrame(() => {
        const appEl = document.querySelector('.memory-app');
        if (!appEl) return;
        const appStyle         = window.getComputedStyle(appEl);
        const appPaddingTop    = parseFloat(appStyle.paddingTop);
        const appPaddingBottom = parseFloat(appStyle.paddingBottom);
        const headerH          = headerRef.current?.offsetHeight || 0;
        const statsH           = statsRef.current?.offsetHeight  || 0;
        const bannerH          = bannerRef.current?.offsetHeight || 0;
        const headerMargin     = headerRef.current ? parseFloat(window.getComputedStyle(headerRef.current).marginBottom) : 0;
        const statsMargin      = statsRef.current  ? parseFloat(window.getComputedStyle(statsRef.current).marginBottom)  : 0;
        const available = window.innerHeight
          - appPaddingTop - appPaddingBottom
          - headerH - headerMargin
          - statsH  - statsMargin
          - bannerH - 16;
        setAvailableHeight(Math.max(available, 100));
      });
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [phase]);

  useEffect(() => {
    clearInterval(timerRef.current);
    if (gameStarted && phase === 'playing') {
      timerRef.current = setInterval(() => setTime((t) => t + 1), 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [gameStarted, phase]);

  const saveScore = useCallback(async (finalScore) => {
    const niveau = level?.label || 'Normal';
    try {
      if (!pendingDuel) {
        // Lu avant l'enregistrement, sinon la partie en cours compterait comme record précédent.
        const prev = await getDocs(query(
          collection(db, 'scores'),
          where('uid',    '==', player.uid),
          where('jeu',    '==', 'memory'),
          where('niveau', '==', niveau)
        ));
        const prevScores = prev.docs.map(d => d.data().score || 0);
        setPersonalBest(prevScores.length ? Math.max(...prevScores) : null);

        await addDoc(collection(db, 'scores'), {
          uid: player.uid, pseudo: player.pseudo,
          jeu: 'memory', niveau, moves, time, score: finalScore,
          date: Date.now(), expiresAt: demoExpiresAt(),
        });
        onRefreshScores();
      } else {
        const opponentKey = myKey === 'challenger' ? 'opponent' : 'challenger';
        const duelRef     = doc(db, 'duels', pendingDuel.id);
        await updateDoc(duelRef, { [`scores.${myKey}`]: finalScore });
        const freshSnap  = await getDoc(duelRef);
        const freshData  = freshSnap.data();
        const oppScore   = freshData?.scores?.[opponentKey];
        const bothPlayed = oppScore !== null && oppScore !== undefined;
        if (bothPlayed) {
          await updateDoc(duelRef, { status: 'finished', finishedAt: Date.now() });
          // En temps réel, les deux joueurs voient déjà le résultat à l'écran.
          if (pendingDuel.mode === 'async') {
            await sendChatMessage(
              privateChatId(pendingDuel.challenger, pendingDuel.opponent),
              player,
              `🏁 Le duel 🃏 Memory est terminé ! Consulte l'historique pour le résultat.`,
              'duel_result'
            );
          }
        }
        const updatedDuel = { ...pendingDuel, scores: { ...(freshData?.scores || {}), [myKey]: finalScore } };
        onNavigate('duelWaiting', updatedDuel);
      }
    } catch (err) {
      logFirestoreError('score memory')(err);
    }
  }, [level, moves, time, pendingDuel, player, myKey, onRefreshScores, onNavigate]);

  // L'effet se relance à chaque seconde (time) et juste après setScore(finalScore) :
  // scoreSavedRef garantit un seul enregistrement par partie.
  useEffect(() => {
    if (scoreSavedRef.current || !gameStarted || cards.length === 0) return;
    const unmatched     = cards.filter((c) => !c.isMatched);
    const onlyBonusLeft = unmatched.length === 2 && unmatched.every((c) => c.isBonus);
    if (!onlyBonusLeft && unmatched.length > 0) return;
    scoreSavedRef.current = true;
    clearInterval(timerRef.current);
    const multiplier = MULTIPLIERS[level?.id] || 1;
    const finalScore = onlyBonusLeft
      ? Math.max(0, score - time * 3) + Math.round(4000 * multiplier)
      : Math.max(0, score - time * 8);
    setScore(finalScore);
    setGameWon(true);
    saveScore(finalScore);
  }, [cards, gameStarted, level, score, time, saveScore]);

  function handleLaunch() {
    clearInterval(countdownIntervalRef.current);
    clearTimeout(previewRef.current);
    clearInterval(timerRef.current);
    setCards((prev) => prev.map((c) => ({ ...c, isFlipped: false })));
    setGameStarted(false);
    setPhase('preview');
    setCountdown(3);
    let count = 3;
    countdownIntervalRef.current = setInterval(() => {
      count--;
      if (count === 0) {
        clearInterval(countdownIntervalRef.current);
        setCountdown(null);
        setCards((prev) => prev.map((c) => ({ ...c, isFlipped: true })));
        previewRef.current = setTimeout(() => {
          setCards((prev) => prev.map((c) => ({ ...c, isFlipped: false })));
          setPhase('playing');
          setGameStarted(true);
        }, 4000);
      } else {
        setCountdown(count);
      }
    }, 1000);
  }

  function handleCardClick(clickedCard) {
    if (phase !== 'playing') return;
    if (locked) return;
    if (clickedCard.isFlipped || clickedCard.isMatched) return;
    const multiplier = MULTIPLIERS[level?.id] || 1;
    setCards((prev) =>
      prev.map((card) => card.id === clickedCard.id ? { ...card, isFlipped: true } : card)
    );
    const newSelected = [...selected, clickedCard];
    setSelected(newSelected);
    if (newSelected.length === 2) {
      setMoves((m) => m + 1);
      setLocked(true);
      const [first, second] = newSelected;
      setTimeout(() => {
        if (first.image === second.image) {
          const newCombo      = combo + 1;
          setCombo(newCombo);
          const basePoints    = Math.round(500 * multiplier);
          const rawComboBonus = newCombo >= 2 ? (newCombo - 1) * 75 : 0;
          const comboBonus    = Math.round(Math.min(rawComboBonus, 750) * multiplier);
          setScore((s) => s + basePoints + comboBonus);
          setCards((prev) =>
            prev.map((card) => card.image === first.image ? { ...card, isMatched: true } : card)
          );
          setSelected([]);
          setLocked(false);
          if (first.isBonus && !bonusUsed) {
            setBonusUsed(true);
            setLocked(true);
            clearInterval(timerRef.current);
            setTimeout(() => {
              const unmatched   = cards.filter((c) => !c.isMatched && !c.isBonus);
              const revealCount = unmatched.length <= 15 ? Math.floor(unmatched.length / 2) : 10;
              const toRevealIds = [...unmatched]
                .sort(() => Math.random() - 0.5).slice(0, revealCount).map((c) => c.id);
              toRevealIds.forEach((id, i) => {
                setTimeout(() => {
                  setCards((prev) => prev.map((c) => c.id === id ? { ...c, isFlipped: true } : c));
                }, i * 800);
              });
              const hideDelay = toRevealIds.length * 800 + 2000;
              setTimeout(() => {
                setCards((prev) =>
                  prev.map((c) =>
                    toRevealIds.includes(c.id) && !c.isMatched ? { ...c, isFlipped: false } : c
                  )
                );
                setLocked(false);
                clearInterval(timerRef.current);
                timerRef.current = setInterval(() => setTime((t) => t + 1), 1000);
              }, hideDelay);
            }, 400);
          }
        } else {
          setCombo(0);
          setScore((s) => Math.max(0, s - 75));
          setTimeout(() => {
            setCards((prev) =>
              prev.map((card) =>
                card.id === first.id || card.id === second.id
                  ? { ...card, isFlipped: false, isNoMatch: false } : card
              )
            );
            setSelected([]);
            setLocked(false);
          }, 800);
        }
      }, 400);
    }
  }

  function handleRestart() {
    clearInterval(timerRef.current);
    clearTimeout(previewRef.current);
    clearInterval(countdownIntervalRef.current);
    setSelected([]); setLocked(false); setMoves(0); setTime(0);
    setScore(0); setCombo(0); setGameStarted(false); setGameWon(false);
    setPhase('difficulty'); setCountdown(null); setBonusUsed(false); setLevel(null);
  }

  function handleLevelSelect(selectedLevel) {
    const hasBonus = selectedLevel.id === 'hard' || selectedLevel.id === 'expert';
    scoreSavedRef.current = false;
    setLevel(selectedLevel);
    setCards(createCards(selectedLevel.paires, hasBonus, ALL_PHOTOS));
    setBonusUsed(false); setPhase('ready'); setGameStarted(false);
    setTime(0); setScore(0); setMoves(0); setCombo(0);
  }

  const multiplier = MULTIPLIERS[level?.id] || 1;

  // L'uid ne suffit pas pour l'affichage : les pseudos sont recopiés dans le duel à sa création.
  const opponentPseudo = myKey === 'challenger' ? pendingDuel?.opponentPseudo : pendingDuel?.challengerPseudo;

  if (phase === 'difficulty') {
    return <DifficultyScreen onSelect={handleLevelSelect} onBack={() => onNavigate('hub')} player={player.pseudo} />;
  }

  const { cols, size } = getLayout(level?.paires || 8, availableHeight);

  return (
    <div className="memory-app">
      <div ref={headerRef}>
        <Header
          player={player}
          levelId={level?.id}
          levelEmoji={level?.emoji}
          levelLabel={level?.label}
          onLevelClick={pendingDuel ? undefined : handleRestart}
          onNavigate={onNavigate}
        />
      </div>

      {phase === 'ready' ? (
        <div className="launch-screen">
          <span className="launch-emoji">{level?.emoji}</span>
          <div className="launch-info-block">
            <span className="launch-level-name">{level?.label}</span>
            <span className="launch-pair-count">{level?.paires} paires</span>
            {pendingDuel && (
              <span style={{ fontSize: 12, color: '#ffd200', marginTop: 4, display: 'block' }}>
                ⚔️ Duel contre {opponentPseudo || 'ton adversaire'}
              </span>
            )}
          </div>
          <button className="launch-btn" onClick={handleLaunch}>
            {pendingDuel ? '⚔️ Lancer le duel' : 'Lancer la partie'}
          </button>
        </div>
      ) : (
        <>
          <div className="stats" ref={statsRef}>
            <div className="stat"><span className="stat-label">Score</span><span className="stat-value">{score}</span></div>
            <div className="stat"><span className="stat-label">Coups</span><span className="stat-value">{moves}</span></div>
            <div className="stat"><span className="stat-label">Temps</span><span className="stat-value">{formatTime(time)}</span></div>
            <button className="restart-btn" onClick={pendingDuel ? () => onNavigate('hub') : handleRestart}>
              {pendingDuel ? '✕ Quitter' : 'Rejouer'}
            </button>
          </div>
          <div className="banner-zone" ref={bannerRef}>
            {phase === 'preview' && countdown === null && (
              <div className="preview-banner">Mémorise les cartes !</div>
            )}
            {phase === 'playing' && combo >= 2 && (
              <div className="combo-banner">
                🔥 Combo x{combo} ! +{Math.round(Math.min((combo - 1) * 75, 750) * multiplier)} pts
              </div>
            )}
          </div>
          <div className="board-wrapper">
            {countdown !== null && (
              <div className="countdown-overlay">
                <div className="countdown-number" key={countdown}>{countdown}</div>
              </div>
            )}
            <Board cards={cards} onCardClick={handleCardClick} cols={cols} size={size} />
          </div>
        </>
      )}

      {/* En duel, saveScore mène à l'écran d'attente du duel à la place de Victory. */}
      {gameWon && !pendingDuel && (
        <Victory
          moves={moves}
          time={time}
          score={score}
          level={level?.label}
          personalBest={personalBest}
          onRestart={handleRestart}
        />
      )}
    </div>
  );
}

export default Memory;