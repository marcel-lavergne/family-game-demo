import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  collection, addDoc, onSnapshot, query, orderBy,
  limit, doc, updateDoc,
} from 'firebase/firestore';
import { db, demoExpiresAt, logFirestoreError } from '../firebase';
import { GLOBAL_CHAT_ID, privateChatId, sendChatMessage } from '../chatMessages';
import './Chat.css';

// Les comptes anonymes s'accumulent pendant 7 jours : seuls les joueurs vus
// récemment sont proposés dans la liste.
const RECENT_PLAYER_MS = 24 * 60 * 60 * 1000;

const NOTIFY_TYPES_EXCLUDED = ['system', 'duel', 'duel_result'];

function chatIdFor(uid, chatKey) {
  return chatKey === GLOBAL_CHAT_ID ? GLOBAL_CHAT_ID : privateChatId(uid, chatKey);
}

function getLastSeen(uid) {
  try { return JSON.parse(localStorage.getItem(`lastseen_${uid}`) || '{}'); }
  catch { return {}; }
}

function saveLastSeen(uid, chatKey) {
  const ls = getLastSeen(uid);
  ls[chatKey] = Date.now();
  localStorage.setItem(`lastseen_${uid}`, JSON.stringify(ls));
}

function getLoginTime(uid) {
  return parseInt(localStorage.getItem(`loginTime_${uid}`) || '0', 10);
}

const STALE_SESSION_AGE = 24 * 60 * 60 * 1000;

// localStorage est partagé entre les onglets, chacun étant un joueur différent : retirer
// les clés d'un onglet encore ouvert ferait réapparaître tous ses messages comme non lus.
// Seules les clés des sessions de plus de 24 h sont donc retirées.
export function pruneStaleChatKeys(currentUid) {
  const now  = Date.now();
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
  keys.forEach((key) => {
    const match = /^(?:loginTime|lastseen)_(.+)$/.exec(key || '');
    if (!match || match[1] === currentUid) return;
    if (now - getLoginTime(match[1]) > STALE_SESSION_AGE) localStorage.removeItem(key);
  });
}

function getTimestamp(date) {
  if (!date) return 0;
  if (typeof date === 'number') return date;
  if (typeof date.toMillis === 'function') return date.toMillis();
  if (date.seconds) return date.seconds * 1000 + Math.round((date.nanoseconds || 0) / 1e6);
  return 0;
}

function formatMsgTime(date) {
  const ts = getTimestamp(date);
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatMsgDate(date) {
  const ts = getTimestamp(date);
  if (!ts) return '';
  const d         = new Date(ts);
  const now       = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString())       return "Aujourd'hui";
  if (d.toDateString() === yesterday.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function isSameDay(d1, d2) {
  return new Date(getTimestamp(d1)).toDateString() === new Date(getTimestamp(d2)).toDateString();
}

function PlayerAvatar({ name, photo, size = 32 }) {
  if (photo) {
    return (
      <img src={photo} alt={name} style={{
        width: size, height: size, borderRadius: '50%',
        objectFit: 'cover', border: '1.5px solid #eee', flexShrink: 0,
      }} />
    );
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: 'linear-gradient(135deg, #e0e0e0, #c0c0c0)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.45, flexShrink: 0,
    }}>
      {name ? name[0].toUpperCase() : '👤'}
    </div>
  );
}

const STATUS_COLOR = {
  online:  '#2ecc71',
  away:    '#f39c12',
  offline: 'rgba(255,255,255,0.25)',
};

function Chat({ player, players, duels, isOpen, onClose, onOpen, onUnreadChange, onDuelAccept, pendingLiveDuel, aboveModal }) {
  const uid = player.uid;

  const [activeChat, setActiveChat]       = useState(null);
  const [messages, setMessages]           = useState([]);
  const [inputValue, setInputValue]       = useState('');
  const [unreadCounts, setUnreadCounts]   = useState({});
  const [lastMsgTimes, setLastMsgTimes]   = useState({});
  const [presenceMap, setPresenceMap]     = useState({});
  const [toasts, setToasts]               = useState([]);
  const [showDuelModal, setShowDuelModal] = useState(false);
  const [duelGame, setDuelGame]           = useState('memory');
  const [duelLevel, setDuelLevel]         = useState('Facile');
  const [duelMode, setDuelMode]           = useState('realtime');
  // Horloge rafraîchie toutes les 30 s pour que les statuts en ligne / absent se mettent à jour sans nouveau message.
  const [now, setNow]                     = useState(() => Date.now());

  const playersByUid = useMemo(
    () => Object.fromEntries(players.map((p) => [p.uid, p])),
    [players]
  );

  const messagesEndRef  = useRef(null);
  const activeChatRef   = useRef(activeChat);
  const isOpenRef       = useRef(isOpen);
  const spamGuard       = useRef({});
  const shownToasts     = useRef(new Set());
  const playersByUidRef = useRef(playersByUid);

  useEffect(() => { activeChatRef.current   = activeChat;   }, [activeChat]);
  useEffect(() => { isOpenRef.current       = isOpen;       }, [isOpen]);
  useEffect(() => { playersByUidRef.current = playersByUid; }, [playersByUid]);

  const pseudoOf = (id) => playersByUid[id]?.pseudo || '?';
  const photoOf  = (id) => playersByUid[id]?.photo || null;

  const otherPlayers = players
    .filter((p) => p.uid !== uid && now - (presenceMap[p.uid]?.lastSeen || 0) < RECENT_PLAYER_MS)
    .sort((a, b) => (lastMsgTimes[b.uid] || 0) - (lastMsgTimes[a.uid] || 0));
  // Clé stable tant que la liste ne change pas, pour ne pas recréer les écoutes à chaque tri.
  const otherPlayersKey = otherPlayers.map((p) => p.uid).sort().join(',');

  const duelInvites = useMemo(() => {
    const loginTime = getLoginTime(uid);
    return duels.filter((d) =>
      d.opponent === uid && d.status === 'pending' && getTimestamp(d.date) > loginTime
    );
  }, [duels, uid]);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isOpen) setActiveChat(null);
  }, [isOpen]);

  useEffect(() => {
    const total = Object.values(unreadCounts).reduce((a, b) => a + b, 0);
    onUnreadChange?.(total);
  }, [unreadCounts, onUnreadChange]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'presence'), (snap) => {
      const map = {};
      snap.docs.forEach((d) => { map[d.id] = d.data(); });
      setPresenceMap(map);
    }, logFirestoreError('chat : présence'));
    return () => unsub();
  }, []);

  useEffect(() => {
    const chatKeys  = [GLOBAL_CHAT_ID, ...otherPlayersKey.split(',').filter(Boolean)];
    const startTime = Date.now();
    const unsubs    = [];

    chatKeys.forEach((key) => {
      const q = query(
        collection(db, 'chats', chatIdFor(uid, key), 'messages'),
        orderBy('date', 'desc'),
        limit(50)
      );

      const unsub = onSnapshot(q, (snap) => {
        const lastTime = getLastSeen(uid)[key] || getLoginTime(uid);
        const received = snap.docs
          .map((d) => d.data())
          .filter((data) => data.from !== uid && !NOTIFY_TYPES_EXCLUDED.includes(data.type));

        const newMsgs = received.filter((data) => getTimestamp(data.date) > lastTime);

        if (!(activeChatRef.current === key && isOpenRef.current)) {
          setUnreadCounts((prev) => ({ ...prev, [key]: newMsgs.length }));
        }

        // Sert à trier la liste des joueurs par dernier message reçu.
        const latestReceived = received.reduce((max, data) => Math.max(max, getTimestamp(data.date)), 0);
        if (latestReceived > 0) {
          setLastMsgTimes((prev) => ({ ...prev, [key]: latestReceived }));
        }

        const recentMsgs = newMsgs.filter((data) => getTimestamp(data.date) > startTime);
        if (recentMsgs.length === 0) return;

        const latestPerSender = {};
        recentMsgs.forEach((data) => {
          const sender = data.from;
          if (!latestPerSender[sender] || getTimestamp(data.date) > getTimestamp(latestPerSender[sender].date)) {
            latestPerSender[sender] = data;
          }
        });

        Object.values(latestPerSender).forEach((data) => {
          const sender = data.from;
          if (activeChatRef.current === key && isOpenRef.current) return;
          const id = `${sender}-${getTimestamp(data.date)}`;
          if (shownToasts.current.has(id)) return;
          const nowMs = Date.now();
          if (!spamGuard.current[sender]) spamGuard.current[sender] = [];
          spamGuard.current[sender] = spamGuard.current[sender].filter((t) => nowMs - t < 10000);
          if (spamGuard.current[sender].length >= 2) return;
          spamGuard.current[sender].push(nowMs);
          shownToasts.current.add(id);
          const photo = playersByUidRef.current[sender]?.photo || null;
          setToasts((prev) => [...prev, { id, pseudo: data.pseudo || '?', photo }]);
          setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
            shownToasts.current.delete(id);
          }, 2500);
        });
      }, logFirestoreError('chat : non-lus'));

      unsubs.push(unsub);
    });

    return () => unsubs.forEach((u) => u());
  }, [uid, otherPlayersKey]);

  useEffect(() => {
    if (!activeChat) { setMessages([]); return; }
    const q = query(collection(db, 'chats', chatIdFor(uid, activeChat), 'messages'), limit(200));
    const unsub = onSnapshot(q, (snap) => {
      const msgs = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => getTimestamp(a.date) - getTimestamp(b.date));
      setMessages(msgs);
    }, logFirestoreError('chat : messages'));
    return () => unsub();
  }, [activeChat, uid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function openChat(chatKey) {
    setActiveChat(chatKey);
    saveLastSeen(uid, chatKey);
    setUnreadCounts((prev) => ({ ...prev, [chatKey]: 0 }));
  }

  async function handleSend(e) {
    e.preventDefault();
    const text = inputValue.trim();
    if (!text || !activeChat) return;
    try {
      await sendChatMessage(chatIdFor(uid, activeChat), player, text);
      setInputValue('');
    } catch (err) {
      logFirestoreError('chat : envoi')(err);
    }
  }

  async function acceptDuel(invite) {
    try {
      await updateDoc(doc(db, 'duels', invite.id), { status: 'accepted', acceptedAt: Date.now() });
    } catch (err) {
      logFirestoreError('duel : acceptation')(err);
      return;
    }
    saveLastSeen(uid, invite.challenger);
    setUnreadCounts((prev) => ({ ...prev, [invite.challenger]: 0 }));
    onClose();
    onDuelAccept(invite);
  }

  function refuseDuel(invite) {
    updateDoc(doc(db, 'duels', invite.id), { status: 'refused' })
      .catch(logFirestoreError('duel : refus'));
  }

  async function sendDuelChallenge() {
    const opponentUid = activeChat;
    const duelData = {
      challenger:       uid,
      opponent:         opponentUid,
      participants:     [uid, opponentUid],
      challengerPseudo: player.pseudo,
      opponentPseudo:   pseudoOf(opponentUid),
      game:             duelGame,
      level:            duelGame === 'blindtest' ? 'Normal' : duelLevel,
      mode:             duelMode,
      status:           'pending',
      scores:           { challenger: null, opponent: null },
      date:             Date.now(),
      expiresAt:        demoExpiresAt(),
    };

    let duelId;
    try {
      const duelRef = await addDoc(collection(db, 'duels'), duelData);
      duelId = duelRef.id;
      const gameLabel = duelGame === 'memory' ? '🃏 Memory' : duelGame === 'puzzle' ? '🧩 Puzzle' : '📸 Blind Test';
      const modeLabel = duelMode === 'realtime' ? 'en direct ⚡' : 'en différé ⏳';
      const levelStr  = duelGame === 'blindtest' ? '' : ` — ${duelLevel}`;
      await sendChatMessage(
        privateChatId(uid, opponentUid),
        player,
        `⚔️ ${player.pseudo} veut t'affronter en ${gameLabel}${levelStr} ${modeLabel} !`,
        'duel'
      );
    } catch (err) {
      logFirestoreError('duel : création')(err);
      if (!duelId) return;
    }

    setShowDuelModal(false);
    onClose();

    if (duelMode === 'async') {
      onDuelAccept({ id: duelId, ...duelData });
    } else {
      onDuelAccept({ id: duelId, ...duelData, _pendingModal: true });
    }
  }

  function getStatus(id) {
    const p = presenceMap[id];
    if (!p) return 'offline';
    if (!p.online) return 'offline';
    if ((now - (p.lastSeen || 0)) > 75000) return 'offline';
    if ((now - (p.lastActive || 0)) < 90000) return 'online';
    return 'away';
  }

  const totalUnread = Object.values(unreadCounts).reduce((a, b) => a + b, 0);

  const activePseudo    = activeChat && activeChat !== GLOBAL_CHAT_ID ? pseudoOf(activeChat) : '';
  const targetStatus    = getStatus(activeChat);
  const realtimeBlocked = duelMode === 'realtime' && targetStatus === 'offline';

  const duelInviteLayer = duelInvites.length > 0 && (
    <div style={{ position: 'fixed', top: 12, left: 12, zIndex: 10002, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 260 }}>
      {duelInvites.map((invite) => {
        const gl = invite.game === 'memory' ? '🃏 Memory' : invite.game === 'puzzle' ? '🧩 Puzzle' : '📸 Blind Test';
        const ml = invite.mode === 'realtime' ? '⚡ Temps réel' : '⏳ En différé';
        const lv = invite.game === 'blindtest' ? '' : ` — ${invite.level}`;
        return (
          <div key={invite.id} style={{
            background: 'rgba(26,26,46,0.95)', backdropFilter: 'blur(10px)',
            border: '1px solid rgba(255,165,0,0.4)', borderRadius: 14,
            padding: '12px 14px', boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
          }}>
            <div style={{ fontSize: 11, color: '#ffd200', fontWeight: 700, marginBottom: 2 }}>
              ⚔️ {invite.challengerPseudo} veut t'affronter !
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)', marginBottom: 2 }}>{gl}{lv}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginBottom: 10 }}>Mode : {ml}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => acceptDuel(invite)} style={{
                flex: 1, padding: '6px 0', border: 'none', borderRadius: 8,
                background: 'linear-gradient(135deg, #11998e, #38ef7d)',
                color: 'white', fontSize: 11, fontWeight: 700, cursor: 'pointer',
              }}>✓ Jouer</button>
              <button onClick={() => refuseDuel(invite)} style={{
                flex: 1, padding: '6px 0', borderRadius: 8,
                background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)',
                color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: 700, cursor: 'pointer',
              }}>✗ Refuser</button>
            </div>
          </div>
        );
      })}
    </div>
  );

  const toastLayer = (
    <div style={{ position: 'fixed', top: 12, right: 12, zIndex: 500, display: 'flex', flexDirection: 'column', gap: 8, pointerEvents: 'none' }}>
      {toasts.map((toast) => (
        <div key={toast.id} style={{
          background: 'rgba(26,26,46,0.88)', backdropFilter: 'blur(10px)',
          border: '1px solid rgba(56,239,125,0.25)', borderRadius: 14,
          padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8, maxWidth: 220,
          animation: 'toastIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
        }}>
          <PlayerAvatar name={toast.pseudo} photo={toast.photo} size={28} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#38ef7d' }}>
              {toast.pseudo}
            </span>
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              t'a envoyé un message !
            </span>
          </div>
        </div>
      ))}
    </div>
  );

  if (!isOpen) {
    return (
      <>
        {duelInviteLayer}
        {toastLayer}
        <button className="chat-bubble" onClick={onOpen}>
          <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
            <path d="M6 8C6 6.9 6.9 6 8 6H24C25.1 6 26 6.9 26 8V18C26 19.1 25.1 20 24 20H18L14 26V20H8C6.9 20 6 19.1 6 18V8Z" fill="white"/>
            <rect x="10" y="12" width="12" height="2" rx="1" fill="#11998e"/>
            <rect x="10" y="9"  width="8"  height="2" rx="1" fill="#11998e" opacity="0.5"/>
          </svg>
          {totalUnread > 0 && (
            <span className="chat-bubble__badge">{totalUnread > 99 ? '99+' : totalUnread}</span>
          )}
        </button>
      </>
    );
  }

  return (
    <>
      {duelInviteLayer}
      {toastLayer}

      {showDuelModal && (
        <div className="duel-modal-overlay" onClick={() => setShowDuelModal(false)}>
          <div className="duel-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 4 }}>
              <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
                <circle cx="10" cy="10" r="4" fill="#2c3e50"/>
                <path d="M4 22c0-4 3-6 6-6s6 2 6 6" fill="#2c3e50"/>
                <circle cx="22" cy="10" r="4" fill="#11998e"/>
                <path d="M16 22c0-4 3-6 6-6s6 2 6 6" fill="#11998e"/>
                <path d="M15 13l2-2 2 2" stroke="#2c3e50" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <h3 style={{ margin: 0 }}>Lancer un défi</h3>
            </div>
            <p className="duel-modal__opponent">
              Tu défies <strong style={{ color: '#2c3e50' }}>{activePseudo}</strong>
            </p>

            <label className="duel-modal__label">Jeu</label>
            <div className="duel-modal__options">
              {['memory', 'puzzle', 'blindtest'].map((g) => (
                <button key={g} className={`duel-option ${duelGame === g ? 'active' : ''}`} onClick={() => setDuelGame(g)}>
                  {g === 'memory' ? '🃏 Memory' : g === 'puzzle' ? '🧩 Puzzle' : '📸 Blind Test'}
                </button>
              ))}
            </div>

            {duelGame !== 'blindtest' && (
              <>
                <label className="duel-modal__label">Niveau</label>
                <div className="duel-modal__options">
                  {['Facile', 'Normal', 'Difficile', 'Expert'].map((l) => (
                    <button key={l} className={`duel-option ${duelLevel === l ? 'active' : ''}`} onClick={() => setDuelLevel(l)}>
                      {l}
                    </button>
                  ))}
                </div>
              </>
            )}

            <label className="duel-modal__label">Mode</label>
            <div className="duel-modal__options">
              <button className={`duel-option ${duelMode === 'realtime' ? 'active' : ''}`} onClick={() => setDuelMode('realtime')}>
                ⚡ Temps réel
              </button>
              <button className={`duel-option ${duelMode === 'async' ? 'active' : ''}`} onClick={() => setDuelMode('async')}>
                ⏳ En différé
              </button>
            </div>

            {realtimeBlocked && (
              <div style={{
                background: '#fff3cd', border: '1px solid #ffc107', borderRadius: 10,
                padding: '8px 12px', marginBottom: 12, fontSize: 12, color: '#856404', fontWeight: 600,
              }}>
                ⚠️ {activePseudo} est hors ligne. Choisis <strong>En différé</strong>.
              </div>
            )}

            {!realtimeBlocked && targetStatus === 'away' && duelMode === 'realtime' && (
              <div style={{
                background: '#fff8e1', border: '1px solid #f39c12', borderRadius: 10,
                padding: '8px 12px', marginBottom: 12, fontSize: 12, color: '#7a4e00', fontWeight: 600,
              }}>
                🟠 {activePseudo} est absent mais la page est ouverte.
              </div>
            )}

            <button
              className="duel-send-btn"
              onClick={sendDuelChallenge}
              disabled={realtimeBlocked}
              style={{ opacity: realtimeBlocked ? 0.4 : 1 }}
            >
              Envoyer le défi →
            </button>
          </div>
        </div>
      )}

      <div className="chat-panel" style={aboveModal ? { zIndex: 10001 } : {}}>
        <div className="chat-panel__header">
          {activeChat && (
            <button className="chat-nav-btn" onClick={() => setActiveChat(null)}>←</button>
          )}
          <span className="chat-panel__title">
            {!activeChat && '💬 Messages'}
            {activeChat === GLOBAL_CHAT_ID && '🌍 Global'}
            {activeChat && activeChat !== GLOBAL_CHAT_ID && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <PlayerAvatar name={activePseudo} photo={photoOf(activeChat)} size={24} />
                {activePseudo}
              </span>
            )}
          </span>
          <button className="chat-nav-btn" onClick={onClose}>✕</button>
        </div>

        {!activeChat ? (
          <div className="chat-list">
            <button className="chat-list__item" onClick={() => openChat(GLOBAL_CHAT_ID)}>
              <span className="chat-list__icon">🌍</span>
              <span className="chat-list__name">Global</span>
              {unreadCounts[GLOBAL_CHAT_ID] > 0 && <span className="chat-badge">{unreadCounts[GLOBAL_CHAT_ID]}</span>}
            </button>

            <div className="chat-list__divider">Privé</div>

            {otherPlayers.length === 0 && <p className="chat-empty">Aucun autre joueur</p>}

            {otherPlayers.map((p) => {
              const status = getStatus(p.uid);
              return (
                <button key={p.uid} className="chat-list__item" onClick={() => openChat(p.uid)}>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <PlayerAvatar name={p.pseudo} photo={p.photo} size={34} />
                    {status !== 'offline' && (
                      <span style={{
                        position: 'absolute', bottom: 0, right: 0,
                        width: 10, height: 10, borderRadius: '50%',
                        background: STATUS_COLOR[status],
                        border: '2px solid white',
                      }} />
                    )}
                  </div>
                  <span className="chat-list__name">{p.pseudo}</span>
                  {unreadCounts[p.uid] > 0 && <span className="chat-badge">{unreadCounts[p.uid]}</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            {activeChat !== GLOBAL_CHAT_ID && (
              <div className="chat-conv-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ position: 'relative' }}>
                    <PlayerAvatar name={activePseudo} photo={photoOf(activeChat)} size={30} />
                    {targetStatus !== 'offline' && (
                      <span style={{
                        position: 'absolute', bottom: 0, right: 0,
                        width: 9, height: 9, borderRadius: '50%',
                        background: STATUS_COLOR[targetStatus],
                        border: '2px solid white',
                      }} />
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'white' }}>
                      {activePseudo}
                    </div>
                    <div style={{ fontSize: 10, color: STATUS_COLOR[targetStatus] }}>
                      {targetStatus === 'online' ? '● En ligne'  :
                       targetStatus === 'away'   ? '● Absent'    :
                                                   '○ Hors ligne'}
                    </div>
                  </div>
                </div>
                <button
                  className="duel-btn"
                  onClick={() => !pendingLiveDuel && setShowDuelModal(true)}
                  disabled={!!pendingLiveDuel}
                  title={pendingLiveDuel ? 'Défi en attente...' : 'Lancer un défi'}
                  style={{ opacity: pendingLiveDuel ? 0.4 : 1, cursor: pendingLiveDuel ? 'not-allowed' : 'pointer' }}
                >
                  <svg width="14" height="14" viewBox="0 0 32 32" fill="none" style={{ marginRight: 4, verticalAlign: 'middle', flexShrink: 0 }}>
                    <circle cx="10" cy="10" r="4" fill="white"/>
                    <path d="M4 22c0-4 3-6 6-6s6 2 6 6" fill="white"/>
                    <circle cx="22" cy="10" r="4" fill="rgba(255,255,255,0.6)"/>
                    <path d="M16 22c0-4 3-6 6-6s6 2 6 6" fill="rgba(255,255,255,0.6)"/>
                    <path d="M15 13l2-2 2 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  Défi
                </button>
              </div>
            )}

            <div className="chat-messages">
              {messages.length === 0 && (
                <p className="chat-empty-msg">Aucun message pour l'instant</p>
              )}
              {messages.map((m, idx) => {
                const showDateSep = idx === 0 || !isSameDay(messages[idx - 1].date, m.date);

                if (m.type === 'duel_result' || m.type === 'system') {
                  return (
                    <React.Fragment key={m.id}>
                      {showDateSep && <div className="chat-date-sep">{formatMsgDate(m.date)}</div>}
                      <div className="chat-msg-system">{m.text}</div>
                    </React.Fragment>
                  );
                }

                return (
                  <React.Fragment key={m.id}>
                    {showDateSep && <div className="chat-date-sep">{formatMsgDate(m.date)}</div>}
                    <div className={`chat-msg ${m.from === uid ? 'chat-msg--mine' : 'chat-msg--theirs'}`}>
                      {m.from !== uid && activeChat === GLOBAL_CHAT_ID && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>
                          <PlayerAvatar name={m.pseudo} photo={photoOf(m.from)} size={18} />
                          <span className="chat-msg__from">{m.pseudo}</span>
                        </div>
                      )}
                      <span className="chat-msg__bubble">{m.text}</span>
                      <span className="chat-msg__time">{formatMsgTime(m.date)}</span>
                    </div>
                  </React.Fragment>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            <form className="chat-input-zone" onSubmit={handleSend}>
              <input
                className="chat-input"
                type="text"
                placeholder="Message..."
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                maxLength={500}
                autoComplete="off"
                autoCorrect="off"
              />
              <button className="chat-send-btn" type="submit">→</button>
            </form>
          </>
        )}
      </div>
    </>
  );
}

export default Chat;
