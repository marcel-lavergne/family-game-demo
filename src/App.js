import React, { useState, useEffect, useCallback } from 'react';
import {
  collection, getDocs, getDoc, doc, onSnapshot,
  query, where, setDoc,
} from 'firebase/firestore';
import { auth, db, demoExpiresAt, logFirestoreError } from './firebase';
import Login            from './components/Login';
import DuelPendingModal from './components/DuelPendingModal';
import Scores           from './components/Scores';
import Profil           from './components/Profil';
import GameHub          from './components/GameHub';
import Memory           from './games/memory/Memory';
import PuzzleGame       from './games/puzzle/PuzzleGame';
import BlindTest        from './games/blindTest/BlindTest';
import Chat, { pruneStaleChatKeys } from './components/Chat';
import DuelList         from './components/DuelList';
import DuelWaiting      from './components/DuelWaiting';
import DuelResult       from './components/DuelResult';
import MentionsLegales, { MENTIONS_HASH } from './components/MentionsLegales';
import './App.css';

function App() {
  // player = { uid, pseudo } : l'uid (auth anonyme) est le seul identifiant.
  const [player,            setPlayer]            = useState(null);
  const [view,              setView]              = useState('loading');
  const [players,           setPlayers]           = useState([]);
  const [scores,            setScores]            = useState([]);
  const [scoresBlindTest,   setScoresBlindTest]   = useState([]);
  const [playerPhoto,       setPlayerPhoto]       = useState(null);
  const [chatOpen,          setChatOpen]          = useState(false);
  const [chatUnread,        setChatUnread]        = useState(0);
  const [currentDuel,       setCurrentDuel]       = useState(null);
  const [myDuels,           setMyDuels]           = useState([]);
  const [pendingLiveDuel,   setPendingLiveDuel]   = useState(null);
  const [showMentions,      setShowMentions]      = useState(() => window.location.hash === MENTIONS_HASH);

  const uid = player?.uid;

  // Reprise de session : l'onglet garde son compte anonyme (browserSessionPersistence).
  useEffect(() => {
    let cancelled = false;
    async function restore() {
      await auth.authStateReady();
      const user = auth.currentUser;
      const snap = user ? await getDoc(doc(db, 'joueurs', user.uid)) : null;
      if (cancelled) return;
      if (snap?.exists()) {
        setPlayer({ uid: user.uid, pseudo: snap.data().pseudo });
        setView('hub');
      } else {
        setView('login');
      }
    }
    restore().catch((err) => {
      logFirestoreError('reprise de session')(err);
      if (!cancelled) setView('login');
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onHashChange = () => setShowMentions(window.location.hash === MENTIONS_HASH);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Liste des joueurs en direct (un nouvel onglet apparaît tout de suite).
  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(collection(db, 'joueurs'), snap => {
      setPlayers(snap.docs.map(d => ({
        uid:    d.id,
        pseudo: d.data().pseudo,
        photo:  d.data().photo || null,
      })));
    }, logFirestoreError('liste des joueurs'));
    return () => unsub();
  }, [uid]);

  const refreshScores = useCallback(async () => {
    try {
      const scoresDocs = await getDocs(collection(db, 'scores'));
      setScores(scoresDocs.docs.map(d => d.data()).sort((a, b) => b.date - a.date));
      const btDocs = await getDocs(collection(db, 'scores_blindtest'));
      setScoresBlindTest(btDocs.docs.map(d => d.data()).sort((a, b) => b.date - a.date));
    } catch (err) {
      logFirestoreError('scores')(err);
    }
  }, []);

  // Chargement initial : seulement une fois connecté (les règles exigent request.auth).
  useEffect(() => {
    if (!uid) return;
    refreshScores();
  }, [uid, refreshScores]);

  // Pseudo et photo en direct (modifiables depuis le Profil).
  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(doc(db, 'joueurs', uid), snap => {
      const data = snap.data();
      if (!data) return;
      setPlayerPhoto(data.photo || null);
      setPlayer(p => (p && p.pseudo !== data.pseudo ? { ...p, pseudo: data.pseudo } : p));
    }, logFirestoreError('profil du joueur'));
    return () => unsub();
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    const presenceRef = doc(db, 'presence', uid);
    const onError     = logFirestoreError('présence');
    setDoc(presenceRef, {
      online:     true,
      lastActive: Date.now(),
      lastSeen:   Date.now(),
      expiresAt:  demoExpiresAt(),
    }).catch(onError);
    const interval = setInterval(() => {
      setDoc(presenceRef, { online: true, lastSeen: Date.now() }, { merge: true }).catch(onError);
    }, 30000);
    const goOffline = () =>
      setDoc(presenceRef, { online: false, lastSeen: Date.now() }, { merge: true }).catch(onError);
    window.addEventListener('beforeunload', goOffline);
    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', goOffline);
      goOffline();
    };
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    const presenceRef = doc(db, 'presence', uid);
    let lastWrite = Date.now();
    function handleActivity() {
      const now = Date.now();
      if (now - lastWrite < 30000) return;
      lastWrite = now;
      setDoc(presenceRef, { online: true, lastActive: now, lastSeen: now }, { merge: true })
        .catch(logFirestoreError('présence'));
    }
    window.addEventListener('click',      handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });
    window.addEventListener('keydown',    handleActivity, { passive: true });
    return () => {
      window.removeEventListener('click',      handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('keydown',    handleActivity);
    };
  }, [uid]);

  // Seule requête sur duels de l'appli : les règles n'autorisent la lecture d'un duel
  // qu'à ses participants, la requête doit donc filtrer sur participants. Chat et DuelList
  // reçoivent cette liste et la filtrent côté client.
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, 'duels'), where('participants', 'array-contains', uid));
    const unsub = onSnapshot(
      q,
      snap => setMyDuels(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      logFirestoreError('duels'),
    );
    return () => unsub();
  }, [uid]);

  const pendingDuelsCount = myDuels.filter(d => d.opponent === uid && d.status === 'pending').length;

  const handleDuelAccept = useCallback((duel) => {
    if (duel._pendingModal) {
      const { _pendingModal, ...cleanDuel } = duel;
      setPendingLiveDuel(cleanDuel);
      setChatOpen(false);
      return;
    }
    setCurrentDuel(duel);
    setChatOpen(false);
    const game = duel?.game;
    if (game === 'puzzle')         setView('puzzle');
    else if (game === 'blindtest') setView('blindtest');
    else                           setView('memory');
  }, []);

  const handleDuelFinished = useCallback((duel) => {
    setCurrentDuel(duel);
    setView('duelResult');
  }, []);

  function handleLogin({ uid: newUid, pseudo, photo }) {
    pruneStaleChatKeys(newUid);
    localStorage.setItem(`loginTime_${newUid}`, Date.now().toString());
    setPlayer({ uid: newUid, pseudo });
    setPlayerPhoto(photo);
    setView('hub');
  }

  function handleNavigate(dest, extraData = null) {
    if (dest === 'duelWaiting' && extraData) setCurrentDuel(extraData);
    setView(dest);
  }

  // pushState ne déclenche pas hashchange : l'état est mis à jour à la main.
  function closeMentions() {
    window.history.pushState(null, '', window.location.pathname + window.location.search);
    setShowMentions(false);
  }

  if (showMentions)       return <MentionsLegales onBack={closeMentions} />;
  if (view === 'loading') return null;
  if (view === 'login')   return <Login onLogin={handleLogin} />;

  function renderMainView() {
    switch (view) {
      case 'hub':
        return (
          <GameHub
            player={player}
            playerPhoto={playerPhoto}
            players={players}
            chatOpen={chatOpen}
            chatUnread={chatUnread}
            pendingDuelsCount={pendingDuelsCount}
            onChatToggle={() => setChatOpen(o => !o)}
            onSelect={game => { setCurrentDuel(null); setView(game); }}
            onNavigate={handleNavigate}
          />
        );
      case 'duels':
        return (
          <DuelList
            player={player}
            duels={myDuels}
            onBack={() => setView('hub')}
            onStartDuel={handleDuelAccept}
            onViewResult={duel => { setCurrentDuel(duel); setView('duelResult'); }}
          />
        );
      case 'duelWaiting':
        return (
          <DuelWaiting
            duel={currentDuel}
            player={player}
            onDuelFinished={handleDuelFinished}
            onAbandon={() => setView('hub')}
            onBack={() => handleNavigate('hub')}
          />
        );
      case 'duelResult':
        return <DuelResult duel={currentDuel} player={player} onBack={() => setView('hub')} />;
      case 'profil':
        return <Profil player={player} playerPhoto={playerPhoto} onBack={() => setView('hub')} />;
      case 'scores':
        return <Scores scores={scores} scoresBlindTest={scoresBlindTest} players={players} onBack={() => setView('hub')} />;
      case 'memory':
        return (
          <Memory
            player={player}
            pendingDuel={currentDuel}
            onRefreshScores={refreshScores}
            onNavigate={handleNavigate}
          />
        );
      case 'puzzle':
        return (
          <PuzzleGame
            player={player}
            pendingDuel={currentDuel}
            onRefreshScores={refreshScores}
            onNavigate={handleNavigate}
          />
        );
      case 'blindtest':
        return (
          <BlindTest
            player={player}
            pendingDuel={currentDuel}
            onRefreshScores={refreshScores}
            onNavigate={handleNavigate}
          />
        );
      default:
        return (
          <GameHub
            player={player}
            playerPhoto={playerPhoto}
            players={players}
            chatOpen={chatOpen}
            chatUnread={chatUnread}
            pendingDuelsCount={pendingDuelsCount}
            onChatToggle={() => setChatOpen(o => !o)}
            onSelect={game => { setCurrentDuel(null); setView(game); }}
            onNavigate={handleNavigate}
          />
        );
    }
  }

  return (
    <>
      {renderMainView()}
      <Chat
        player={player}
        players={players}
        duels={myDuels}
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        onOpen={() => setChatOpen(true)}
        onUnreadChange={setChatUnread}
        onDuelAccept={handleDuelAccept}
        pendingLiveDuel={pendingLiveDuel}
        aboveModal={chatOpen && !!pendingLiveDuel}
      />
      {pendingLiveDuel && (
        <DuelPendingModal
          duel={pendingLiveDuel}
          player={player}
          onChatOpen={() => setChatOpen(true)}
          onAccepted={(duel) => {
            setPendingLiveDuel(null);
            handleDuelAccept(duel);
          }}
          onCancelled={() => setPendingLiveDuel(null)}
        />
      )}
    </>
  );
}

export default App;