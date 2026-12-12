import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Reorder, motion } from 'framer-motion';
import type { Card, PrivateGameSnapshot, PublicGameSnapshot, Rank } from '@project420/shared';
import { EVENTS } from './events';

const SERVER = import.meta.env.VITE_SERVER_URL ?? 'http://localhost:4000';
let socket: Socket | null = null;
type Ack = { ok: boolean; data?: any; error?: string };
const SUIT_GLYPHS = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' } as const;

export default function App() {
  const [username, setUsername] = useState('Player');
  const [roomCode, setRoomCode] = useState('');
  const [publicState, setPublicState] = useState<PublicGameSnapshot | null>(null);
  const [privateState, setPrivateState] = useState<PrivateGameSnapshot | null>(null);
  const [orderedHand, setOrderedHand] = useState<Card[]>([]);
  const [message, setMessage] = useState('Create a room or join friends with a room code.');
  const [selected, setSelected] = useState<string[]>([]);
  const [claim, setClaim] = useState<Rank>('A');
  const [busy, setBusy] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [actionAnimation, setActionAnimation] = useState<any>(null);
  const orderedHandRef = useRef<Card[]>([]);
  const animationTimer = useRef<number | null>(null);
  const draggedCard = useRef(false);

  function connect() {
    if (!socket) {
      socket = io(SERVER);
      socket.on(EVENTS.ROOM_STATE, (state: PublicGameSnapshot) => setPublicState(state));
      socket.on(EVENTS.PRIVATE_STATE, (state: PrivateGameSnapshot) => {
        setPrivateState(state);
        orderedHandRef.current = state.hand;
        setOrderedHand(state.hand);
      });
      socket.on('game:challenge-result', (result) => {
        setMessage(result.truthful ? 'The claim was TRUE. Challenger collects the pile.' : 'BLUFF CAUGHT! The player who played collects the pile.');
        setActionAnimation({ kind: 'challenge-reveal', ...result });
        if (animationTimer.current) window.clearTimeout(animationTimer.current);
        animationTimer.current = window.setTimeout(() => {
          setActionAnimation({ kind: 'pile-collect', ...result });
          animationTimer.current = window.setTimeout(() => setActionAnimation(null), 1900);
        }, 1500);
      });
      socket.on('game:skip-result', (result) => {
        const skipped = 'A player';
        setMessage(`${skipped} skipped. The turn passes to the next player.`);
        setActionAnimation({ kind: 'skip', ...result, skippedName: skipped });
        if (animationTimer.current) window.clearTimeout(animationTimer.current);
        animationTimer.current = window.setTimeout(() => setActionAnimation(null), 1500);
      });
      socket.on('connect_error', () => setMessage('Cannot reach the game server. Start the server and try again.'));
    }
    return socket;
  }
  function request(event: string, payload: unknown) {
    const s = connect(); setBusy(true);
    s.emit(event, payload, (ack: Ack) => {
      setBusy(false);
      if (!ack?.ok) { setMessage(ack?.error ?? 'Request failed'); return; }
      if (ack.data?.room) {
        setPublicState(ack.data.room);
        setPrivateState(ack.data.private);
        if (ack.data.private?.hand) setOrderedHand(ack.data.private.hand);
        setRoomCode(ack.data.room.roomCode);
      }
      setMessage('Connected. Game state is synchronized with the server.');
    });
  }
  function createRoom() { request(EVENTS.ROOM_CREATE, { username, challengeSeconds: 10 }); }
  function joinRoom() { request(EVENTS.ROOM_JOIN, { username, roomCode: roomCode.toUpperCase() }); }
  function toggleCard(id: string) { setSelected((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]); }
  function play() { if (!roomCode || !selected.length) return; request(EVENTS.CARD_PLAY, { roomCode, cardIds: selected, claimedRank: claim }); setSelected([]); }
  function commitHandOrder(cards: Card[]) {
    orderedHandRef.current = cards;
    setOrderedHand(cards);
    const s = connect();
    s.emit(EVENTS.HAND_REORDER, { roomCode, cardIds: cards.map((card) => card.id) }, (ack: Ack) => {
      if (!ack?.ok) {
        setMessage(ack?.error ?? 'Could not save card arrangement.');
        if (privateState) { orderedHandRef.current = privateState.hand; setOrderedHand(privateState.hand); }
        return;
      }
      setMessage('Your card arrangement is synchronized. Other players can see the card backs move.');
    });
  }
  function moveCardBy(cardId: string, delta: number) {
    const current = orderedHandRef.current;
    const from = current.findIndex((card) => card.id === cardId);
    const to = Math.max(0, Math.min(current.length - 1, from + delta));
    if (from < 0 || from === to) return;
    const next = [...current];
    const [card] = next.splice(from, 1);
    next.splice(to, 0, card);
    commitHandOrder(next);
  }

  const me = publicState?.players.find((p) => p.id === socket?.id);
  const isMyTurn = publicState?.currentPlayerId === socket?.id;
  const selectedCount = selected.length;
  const handIds = useMemo(() => new Set(orderedHand.map((card) => card.id)), [orderedHand]);
  useEffect(() => {
    if (privateState && privateState.hand.length !== orderedHandRef.current.length) {
      orderedHandRef.current = privateState.hand;
      setOrderedHand(privateState.hand);
    }
  }, [privateState, orderedHand.length]);
  useEffect(() => () => { if (animationTimer.current) window.clearTimeout(animationTimer.current); }, []);

  return <main className="app-shell">
    <header className="topbar"><div className="brand-mark">420</div><div><div className="brand-title">PROJECT 420</div><div className="brand-subtitle">SAME FRIENDS. SAME BLUFFS. NEW TABLE.</div></div><div className="online-pill"><span/> LIVE TABLE</div></header>
    {!publicState ? <section className="welcome-card"><div className="eyebrow">THE CLASSIC GAME OF TRUST & DECEPTION</div><h1>One table.<br/><em>Zero honest friends.</em></h1><p className="intro">Pull up a chair, keep your cards close, and decide who’s telling the truth.</p><label>Your name<input value={username} maxLength={24} onChange={(e) => setUsername(e.target.value)} placeholder="Enter a nickname"/></label><div className="actions"><button className="primary" disabled={busy || !username.trim()} onClick={createRoom}>Create a room</button><div className="join-row"><input value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase())} maxLength={6} placeholder="ROOM CODE"/><button disabled={busy || !username.trim() || roomCode.length !== 6} onClick={joinRoom}>Join friends</button></div></div><div className="status-line">{message}</div></section> : <>
      <div className="room-strip"><span>ROOM <b>{publicState.roomCode}</b></span><span>{publicState.players.length}/6 PLAYERS</span><span>{publicState.status.toUpperCase()}</span></div>
      <section className="table-scene"><div className="table-felt"><div className="table-center"><div className="pile-stack"><span className="pile-count">{publicState.pileCount}</span><small>CARDS IN THE PILE</small></div>{publicState.latestClaim ? <div className="claim-label">{publicState.latestClaim.count} × {publicState.latestClaim.rank}{' '}<small>CLAIMED</small></div> : <div className="claim-label muted">THE TABLE IS CLEAR</div>}{publicState.latestClaim && isMyTurn && publicState.latestClaim.playerId !== socket?.id && <button className="challenge" onClick={() => request(EVENTS.CHALLENGE, { roomCode })} disabled={busy}>CALL BLUFF</button>}{isMyTurn && publicState.status === 'playing' && <button className="skip-turn" onClick={() => request(EVENTS.SKIP_TURN, { roomCode })} disabled={busy}>SKIP TURN ↷</button>}</div>
        <div className="seats">{publicState.players.map((p, i) => <div className={`seat seat-${i}`} key={p.id}><div className="avatar">{p.username.slice(0,1).toUpperCase()}</div><b>{p.username}{p.isHost ? ' ★' : ''}</b><span>{p.cardCount} cards</span><div className="mini-hand" aria-label={`${p.cardCount} face-down cards`}>
          {p.handSlots.map((slot, index) => {
            const total = p.handSlots.length;
            const midpoint = (total - 1) / 2;
            const spread = midpoint > 0 ? (index - midpoint) / midpoint : 0;
            // Use almost the full available fan width. A small fixed step
            // makes a 15-card hand look like only two or three cards.
            const step = Math.min(18, 300 / Math.max(1, total - 1));
            const offsetX = (index - midpoint) * step;
            const angle = spread * Math.min(25, Math.max(9, total * 0.9));
            const drop = Math.pow(Math.abs(spread), 1.65) * Math.min(22, total * 0.85);
            // CSS owns the fan transform. Framer Motion's layout projection
            // also writes transform, which can override the per-card fan
            // transform and make the backs collapse into a stack. CSS
            // transitions animate each slot safely when the order changes.
            return <i
              key={slot}
              style={{
                zIndex: index + 1,
                '--back-x': `${offsetX}px`,
                '--back-angle': `${angle}deg`,
                '--back-drop': `${drop}px`
              } as any}
            />;
          })}
        </div><small>{p.id === publicState.currentPlayerId ? '● THEIR TURN' : p.connected ? 'CONNECTED' : 'DISCONNECTED'}</small></div>)}</div>
      </div>{actionAnimation && <div className={`action-animation ${actionAnimation.kind}`} key={`${actionAnimation.kind}-${actionAnimation.skippedPlayerId ?? actionAnimation.collectorId ?? ''}-${actionAnimation.pileCardCount ?? actionAnimation.pendingClaimPlayerId ?? ''}`}><motion.div className="action-animation-card" initial={{ opacity: 0, y: 18, scale: .88 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 20 }}>{actionAnimation.kind === 'skip' ? <><strong>TURN SKIPPED</strong><span>{actionAnimation.skippedName} passed the turn</span><b>→ NEXT PLAYER</b></> : actionAnimation.kind === 'challenge-reveal' ? <><strong>{actionAnimation.truthful ? 'CLAIM WAS TRUE' : 'BLUFF CAUGHT!'}</strong><span>Revealed cards</span><div className="revealed-cards">{(actionAnimation.revealedCards ?? []).map((card: Card) => <div className={`revealed-card ${card.suit === 'hearts' || card.suit === 'diamonds' ? 'red' : ''}`} key={card.id}><b>{card.rank}</b><span>{SUIT_GLYPHS[card.suit]}</span></div>)}</div></> : <><strong>COLLECTING THE PILE</strong><span>{actionAnimation.pileCardCount} cards → {publicState.players.find((player) => player.id === actionAnimation.collectorId)?.username ?? 'player'}</span><div className="flying-card-backs">{Array.from({ length: Math.min(8, actionAnimation.pileCardCount ?? 0) }, (_, index) => <motion.i key={index} initial={{ y: -18, x: (index - 3.5) * 8, rotate: (index - 3.5) * 5, opacity: 0 }} animate={{ y: 46 + (index % 3) * 8, x: (index - 3.5) * 28, rotate: (index - 3.5) * 12, opacity: 1 }} transition={{ duration: .65, delay: index * .055 }} />)}</div></>}</motion.div></div>}</section>
      {publicState.status === 'lobby' && <div className="lobby-actions"><p>Everyone ready? The host can deal the cards when the table is set.</p><button onClick={() => request(EVENTS.ROOM_READY, { roomCode })}>I'm ready</button><button className="primary" onClick={() => request(EVENTS.ROOM_START, { roomCode })}>Deal the cards</button></div>}
      {privateState && publicState.status === 'playing' && <section className="hand-panel"><div className="hand-heading"><div><div className="eyebrow">YOUR HAND</div><h2>{orderedHand.length} cards <span>· drag cards to arrange them your way</span></h2><div className="hand-tip">Grab a card and move it left or right. Your opponents see the card backs rearrange.</div></div><div className="play-controls"><select value={claim} onChange={(e) => setClaim(e.target.value as Rank)} aria-label="Claimed rank">{['A','2','3','4','5','6','7','8','9','10','J','Q','K'].map(r => <option key={r} value={r}>{r}</option>)}</select><button className="primary" disabled={!selectedCount || !isMyTurn || busy} onClick={play}>Play {selectedCount || ''} cards</button></div></div>
        <Reorder.Group axis="x" values={orderedHand} onReorder={(next) => { orderedHandRef.current = next; setOrderedHand(next); }} className="hand-cards" as="div" style={{ '--hand-count': orderedHand.length } as CSSProperties}>
          {orderedHand.map((card, index) => {
            const midpoint = (orderedHand.length - 1) / 2;
            const spread = midpoint > 0 ? (index - midpoint) / midpoint : 0;
            const fanAngle = spread * Math.min(15, Math.max(5, orderedHand.length * 0.55));
            const fanDrop = Math.pow(Math.abs(spread), 1.55) * Math.min(24, orderedHand.length * 0.85);
            return <Reorder.Item key={card.id} value={card} as="div" drag="x" dragElastic={0.12} dragMomentum={false} onDragStart={() => { draggedCard.current = true; setDraggingId(card.id); }} onDragEnd={() => { window.setTimeout(() => { draggedCard.current = false; setDraggingId(null); }, 100); const finalOrder = orderedHandRef.current; if (handIds.has(card.id)) commitHandOrder(finalOrder); }} className="card-slot" style={{ zIndex: draggingId === card.id ? 500 : selected.includes(card.id) ? 300 : index, flexBasis: `clamp(30px, ${Math.min(56, 1160 / Math.max(1, orderedHand.length))}px, 56px)`, width: `clamp(30px, ${Math.min(56, 1160 / Math.max(1, orderedHand.length))}px, 56px)` }}>
              <button type="button" className={`playing-card ${selected.includes(card.id) ? 'selected' : ''} ${card.suit === 'hearts' || card.suit === 'diamonds' ? 'red' : ''}`} style={{ '--fan-angle': `${fanAngle}deg`, '--fan-y': `${fanDrop}px` } as CSSProperties} onClick={() => { if (!draggedCard.current) toggleCard(card.id); }} aria-label={`${card.rank} of ${card.suit}${selected.includes(card.id) ? ', selected' : ''}`}><span>{card.rank}</span><strong>{SUIT_GLYPHS[card.suit]}</strong><small className="card-index">{index + 1}</small></button>
            </Reorder.Item>;
          })}
        </Reorder.Group>
        <div className="hand-tools"><span>{selectedCount ? `${selectedCount} selected` : 'No cards selected'} · {isMyTurn ? 'Your turn' : 'Waiting for your turn'}</span><div><button disabled={!orderedHand.length} onClick={() => moveCardBy(orderedHand[0]?.id, 1)}>Nudge first →</button><button disabled={!orderedHand.length} onClick={() => moveCardBy(orderedHand[orderedHand.length - 1]?.id, -1)}>← Nudge last</button></div></div>
        <p className="hint">Drag with your mouse or finger to reorder. Click cards to select them for a play. New cards are added to the end of your hand.</p>
      </section>}
      {publicState.status === 'finished' && <div className="status-line">Winner: {publicState.winnerId}</div>}
    </>}
    <footer><span>PROJECT 420</span><span>PLAY THE PLAYER, NOT JUST THE CARDS.</span></footer>
  </main>;
}
