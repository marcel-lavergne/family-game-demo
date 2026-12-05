import React, { useState, useEffect, useRef } from 'react';
import { collection, addDoc, getDocs, doc, updateDoc, getDoc, query, where } from 'firebase/firestore';
import { db, demoExpiresAt, logFirestoreError } from '../../firebase';
import { ALIASES, FAMILY_MEMBERS } from '../../demo/familyData';
import { privateChatId, sendChatMessage } from '../../chatMessages';
import Header from '../../components/Header';
import './BlindTest.css';

// Une entrée par photo : answer = id du membre (clé d'ALIASES), name = nom affiché.
const BLIND_TEST_PHOTOS = FAMILY_MEMBERS.flatMap((m) =>
  m.photos.map((src) => ({ src, answer: m.id, name: m.name }))
);

const TOTAL_PHOTOS  = 12;
const REVEAL_TIME   = 15;
const TICK_INTERVAL = 500;
const MAX_BLUR      = 30;

function calcPoints(elapsedSeconds) {
  if (elapsedSeconds >= REVEAL_TIME) return 50;
  const ratio = Math.min(elapsedSeconds / REVEAL_TIME, 1);
  return Math.round(1000 - ratio * 950);
}

function normalize(str) {
  return str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function isCorrect(input, answer) {
  const guess    = normalize(input);
  const accepted = ALIASES[answer] ?? [answer];
  return accepted.map(normalize).includes(guess);
}

function pickRandom(arr, count) {
  return [...arr].sort(() => Math.random() - 0.5).slice(0, count);
}

function preloadImage(src) {
  return new Promise((resolve) => {
    const img   = new Image();
    img.onload  = () => resolve();
    img.onerror = () => resolve();
    img.src     = src;
  });
}

function BlindTest({ player, onRefreshScores, onNavigate, pendingDuel }) {
  const [photos, setPhotos]             = useState(() => pickRandom(BLIND_TEST_PHOTOS, TOTAL_PHOTOS));
  const [photoIndex, setPhotoIndex]     = useState(0);
  const [elapsed, setElapsed]           = useState(0);
  const [photoReady, setPhotoReady]     = useState(false);
  const [inputValue, setInputValue]     = useState('');
  const [feedback, setFeedback]         = useState(null);
  const [score, setScore]               = useState(0);
  const [errors, setErrors]             = useState(0);
  const [correct, setCorrect]           = useState(0);
  const [phase, setPhase]               = useState('playing');
  const [personalBest, setPersonalBest] = useState(null);
  // Après une erreur, la bonne réponse reste visible en vignette sur la photo suivante.
  const [prevHint, setPrevHint]         = useState(null);

  const tickRef    = useRef(null);
  const inputRef   = useRef(null);
  const elapsedRef = useRef(0);

  const myKey = pendingDuel?.challenger === player.uid ? 'challenger' : 'opponent';

  useEffect(() => {
    if (photos.length === 0) return;
    setPhotoReady(false);
    preloadImage(photos[photoIndex].src).then(() => setPhotoReady(true));
  }, [photoIndex, photos]);

  useEffect(() => {
    if (phase === 'playing') inputRef.current?.focus();
  }, [phase, photoIndex]);

  useEffect(() => {
    if (phase !== 'playing' || !photoReady || photos.length === 0) return;
    setElapsed(0);
    clearInterval(tickRef.current);
    tickRef.current = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + TICK_INTERVAL / 1000;
        if (next >= REVEAL_TIME) { clearInterval(tickRef.current); return REVEAL_TIME; }
        return next;
      });
    }, TICK_INTERVAL);
    return () => clearInterval(tickRef.current);
  }, [photoIndex, phase, photoReady, photos.length]);

  useEffect(() => { elapsedRef.current = elapsed; }, [elapsed]);

  // elapsed est lu par une ref : en dépendance, il provoquerait une écriture Firestore toutes les 500 ms.
  useEffect(() => {
    if (!pendingDuel || phase !== 'playing' || photos.length === 0) return;
    const currentPh = photos[photoIndex];
    updateDoc(doc(db, 'duels', pendingDuel.id), {
      [`spectator.${myKey}`]: {
        photoIndex, totalPhotos: TOTAL_PHOTOS,
        blurAmount: Math.max(0, (MAX_BLUR / 2) * (1 - elapsedRef.current / REVEAL_TIME)),
        currentPhotoSrc: currentPh?.src || '',
        score, errors, correct, finished: false,
      },
    }).catch(logFirestoreError('spectateur blind test'));
  }, [pendingDuel, phase, photos, photoIndex, myKey, score, errors, correct]);

  useEffect(() => {
    if (!prevHint) return;
    const t = setTimeout(() => setPrevHint(null), 3000);
    return () => clearTimeout(t);
  }, [prevHint]);

  const blurAmount = photoReady
    ? Math.max(0, (MAX_BLUR / 2) * (1 - elapsed / REVEAL_TIME))
    : MAX_BLUR / 2;

  function handleSubmit(e) {
    e.preventDefault();
    if (phase !== 'playing') return;
    const input   = inputValue.trim();
    const current = photos[photoIndex];
    if (!input || !current) return;
    clearInterval(tickRef.current);
    if (isCorrect(input, current.answer)) {
      const pts        = calcPoints(elapsed);
      const newScore   = score + pts;
      const newCorrect = correct + 1;
      setScore(newScore);
      setCorrect(newCorrect);
      setInputValue('');
      setFeedback({ type: 'correct', text: `✓ Bravo ! +${pts} pts` });
      setPhase('feedback');
      setTimeout(() => {
        setFeedback(null);
        setPrevHint(null);
        goNextPhoto(photoIndex, errors, newCorrect, newScore);
      }, 1200);
    } else {
      const newErrors = errors + 1;
      setErrors(newErrors);
      setInputValue('');
      setFeedback({ type: 'wrong', text: `✗ C'était ${current.name}` });
      setPhase('feedback');
      const hint = { src: current.src, name: current.name };
      setTimeout(() => {
        setFeedback(null);
        setPrevHint(hint);
        goNextPhoto(photoIndex, newErrors, correct, score);
      }, 1800);
    }
  }

  function goNextPhoto(currentIndex, currentErrors, currentCorrect, currentScore) {
    const nextIndex = currentIndex + 1;
    if (nextIndex >= TOTAL_PHOTOS) {
      saveScore(currentScore, currentErrors, currentCorrect);
      setPhase('end');
    } else {
      setPhotoIndex(nextIndex);
      setElapsed(0);
      setPhase('playing');
    }
  }

  async function saveScore(finalScore, finalErrors, finalCorrect) {
    try {
      if (pendingDuel) {
        const opponentKey = myKey === 'challenger' ? 'opponent' : 'challenger';
        const duelRef     = doc(db, 'duels', pendingDuel.id);
        updateDoc(duelRef, {
          [`spectator.${myKey}.finished`]: true,
          [`spectator.${myKey}.score`]:    finalScore,
        }).catch(logFirestoreError('spectateur blind test'));
        await updateDoc(duelRef, { [`scores.${myKey}`]: finalScore });
        const freshSnap  = await getDoc(duelRef);
        const freshData  = freshSnap.data();
        const oppScore   = freshData?.scores?.[opponentKey];
        const bothPlayed = oppScore !== null && oppScore !== undefined;
        if (bothPlayed) {
          await updateDoc(duelRef, { status: 'finished', finishedAt: Date.now() });
          if (pendingDuel.mode === 'async') {
            await sendChatMessage(
              privateChatId(pendingDuel.challenger, pendingDuel.opponent),
              player,
              `🏁 Le duel 📸 Blind Test est terminé ! Consulte l'historique pour le résultat.`,
              'duel_result'
            );
          }
        }
        const updatedDuel = {
          ...pendingDuel,
          scores: { ...(freshData?.scores || {}), [myKey]: finalScore },
        };
        onNavigate('duelWaiting', updatedDuel);
      } else {
        const prev = await getDocs(query(
          collection(db, 'scores_blindtest'),
          where('uid', '==', player.uid)
        ));
        const prevScores = prev.docs.map(d => d.data().score || 0);
        setPersonalBest(prevScores.length ? Math.max(...prevScores) : null);
        await addDoc(collection(db, 'scores_blindtest'), {
          uid:       player.uid,
          pseudo:    player.pseudo,
          score:     finalScore,
          errors:    finalErrors,
          correct:   finalCorrect,
          date:      Date.now(),
          expiresAt: demoExpiresAt(),
        });
        onRefreshScores();
      }
    } catch (err) {
      logFirestoreError('score blind test')(err);
    }
  }

  function handleRestart() {
    clearInterval(tickRef.current);
    setPhotos(pickRandom(BLIND_TEST_PHOTOS, TOTAL_PHOTOS));
    setPhotoIndex(0); setElapsed(0); setPhotoReady(false);
    setInputValue(''); setFeedback(null); setPrevHint(null);
    setScore(0); setErrors(0); setCorrect(0);
    setPhase('playing'); setPersonalBest(null);
  }

  const currentPhoto    = photos[photoIndex];
  const progressPercent = (elapsed / REVEAL_TIME) * 100;
  const isFirstGame     = personalBest === null;
  const isNewRecord     = isFirstGame || score > personalBest;
  const diff            = isFirstGame ? null : Math.abs(score - personalBest);

  return (
    <div className="blindtest-app">
      <Header player={player} onNavigate={onNavigate} />

      <div className="bt-counter">
        Photo {photoIndex + 1} sur {TOTAL_PHOTOS}
        {pendingDuel && <span style={{ marginLeft: 8, fontSize: 11, color: '#ffd200' }}>⚔️ Duel</span>}
      </div>

      <div className="bt-score-lives">
        <div className="bt-stat"><span className="bt-stat-label">Score</span><span className="bt-stat-value">{score}</span></div>
        <div className="bt-stat"><span className="bt-stat-label">✓ Bons</span><span className="bt-stat-value">{correct}</span></div>
      </div>

      <div className="bt-photo-zone" style={{ position: 'relative' }}>
        {photoReady ? (
          <img src={currentPhoto.src} alt="Who is it?" className="bt-photo" style={{ filter: `blur(${blurAmount}px)` }} />
        ) : (
          <div className="bt-photo-loading">Chargement...</div>
        )}

        {prevHint && (
          <div style={{
            position: 'absolute', bottom: 8, right: 8,
            display: 'flex', alignItems: 'center', gap: 8,
            background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)',
            borderRadius: 12, padding: '6px 10px',
            border: '1px solid rgba(231,76,60,0.6)',
            animation: 'hintIn 0.3s ease',
            zIndex: 10,
          }}>
            <img
              src={prevHint.src}
              alt={prevHint.name}
              style={{
                width: 44, height: 44, borderRadius: 8,
                objectFit: 'cover', filter: 'none',
                border: '2px solid rgba(231,76,60,0.8)',
                flexShrink: 0,
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', lineHeight: 1.2 }}>C'était</span>
              <span style={{
                fontSize: 14, fontWeight: 800, color: 'white',
                textTransform: 'capitalize', lineHeight: 1.3,
              }}>
                {prevHint.name}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="bt-progress-bar">
        <div className="bt-progress-fill" style={{ width: `${progressPercent}%` }} />
      </div>

      <div className="bt-input-zone">
        <form onSubmit={handleSubmit} style={{ width: '100%' }}>
          <input
            ref={inputRef}
            type="text"
            className={`bt-input ${feedback ? feedback.type : ''}`}
            placeholder={elapsed >= REVEAL_TIME ? 'Photo dévoilée... tape son nom !' : 'Tape son nom...'}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={phase !== 'playing'}
            autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck="false"
          />
        </form>
        {feedback && <div className={`bt-feedback ${feedback.type}`}>{feedback.text}</div>}
      </div>

      {phase === 'end' && !pendingDuel && (
        <div className="bt-end-overlay">
          <div className="bt-end-card">
            <span className="bt-end-emoji">🎉</span>
            <h2>Terminé !</h2>
            <p className="bt-end-subtitle">Tu as reconnu toute la famille !</p>
            <div className="bt-end-stats">
              <div className="bt-end-stat"><span className="bt-end-stat-label">Score</span><span className="bt-end-stat-value">{score}</span></div>
              <div className="bt-end-stat"><span className="bt-end-stat-label">Bons</span><span className="bt-end-stat-value">{correct}</span></div>
              <div className="bt-end-stat"><span className="bt-end-stat-label">Erreurs</span><span className="bt-end-stat-value">{errors}</span></div>
            </div>
            <div style={{
              margin: '10px 0', padding: '10px 16px', borderRadius: '12px', textAlign: 'center',
              background: isNewRecord ? 'linear-gradient(135deg, #f6d365, #fda085)' : 'rgba(255,255,255,0.15)',
              color: isNewRecord ? '#7a3800' : 'rgba(255,255,255,0.7)',
            }}>
              {isFirstGame ? (
                <span style={{ fontSize: '14px', fontWeight: '700' }}>🌟 Première partie — c'est ton record !</span>
              ) : isNewRecord ? (
                <span style={{ fontSize: '14px', fontWeight: '700' }}>🏆 Nouveau record ! (+{diff} pts par rapport à avant)</span>
              ) : (
                <span style={{ fontSize: '13px' }}>Ton record : <strong>{personalBest} pts</strong> (-{diff} pts)</span>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', width: '100%' }}>
              <button className="bt-end-btn" onClick={handleRestart}>🔄 Rejouer</button>
              <button className="bt-end-btn secondary" onClick={() => onNavigate('hub')}>← Menu</button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes hintIn {
          from { opacity: 0; transform: translateY(8px) scale(0.95); }
          to   { opacity: 1; transform: translateY(0)   scale(1); }
        }
      `}</style>
    </div>
  );
}

export default BlindTest;