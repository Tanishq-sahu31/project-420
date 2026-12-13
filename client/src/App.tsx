import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Reorder, motion } from 'framer-motion';
import { RANKS, type Card, type PrivateGameSnapshot, type PublicGameSnapshot, type Rank } from '@project420/shared';
import { EVENTS } from './events';

const SERVER = import.meta.env.VITE_SERVER_URL ?? 'http://localhost:4000';
let socket: Socket | null = null;
const SESSION_TOKEN_KEY = 'project420-session-token';
type Ack = { ok: boolean; data?: any; error?: string };
const SUIT_GLYPHS = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' } as const;

const PIP_POSITIONS: Record<string, Array<[number, number]>> = {
  '2': [[50,32],[50,118]],
  '3': [[50,28],[50,75],[50,122]],
  '4': [[28,32],[72,32],[28,118],[72,118]],
  '5': [[28,32],[72,32],[50,75],[28,118],[72,118]],
  '6': [[28,28],[72,28],[28,75],[72,75],[28,122],[72,122]],
  '7': [[28,28],[72,28],[28,68],[50,75],[72,82],[28,122],[72,122]],
  '8': [[28,25],[72,25],[28,58],[72,58],[28,92],[72,92],[28,125],[72,125]],
  '9': [[28,25],[72,25],[28,58],[72,58],[50,75],[28,92],[72,92],[28,125],[72,125]],
  '10': [[28,22],[72,22],[28,48],[72,48],[28,75],[72,75],[28,102],[72,102],[28,128],[72,128]]
};

function CardFace({ card, index }: { card: Card; index: number }) {
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  const glyph = SUIT_GLYPHS[card.suit];
  const court = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';
  const pips = PIP_POSITIONS[card.rank] ?? [];
  return <svg className={`card-face-svg ${red ? 'red' : 'black'}`} viewBox="0 0 100 150" role="img" aria-label={`${card.rank === 'J' ? 'Jack' : card.rank === 'Q' ? 'Queen' : card.rank === 'K' ? 'King' : card.rank} of ${card.suit}`}>
    <rect x="1" y="1" width="98" height="148" rx="7" fill="#f7f1e4" stroke="#c9bea9" strokeWidth="1.5"/>
    <text x="9" y="18" className="face-corner-rank">{card.rank}</text>
    <text x="10" y="31" className="face-corner-suit">{glyph}</text>
    {court ? <g className={`court-art court-${card.rank}`}>
      <defs>
        <clipPath id={`court-clip-${card.id.replace(/[^a-zA-Z0-9_-]/g, '')}`}><rect x="8" y="35" width="84" height="82" rx="5"/></clipPath>
      </defs>
      <rect x="8" y="35" width="84" height="82" rx="5" fill="#efe4cc" stroke="currentColor" strokeWidth="1.6"/>
      <rect x="12" y="39" width="76" height="74" rx="3" fill="none" stroke="#b9985e" strokeWidth=".8"/>
      <path d="M14 48 Q50 36 86 48 M14 105 Q50 117 86 105" fill="none" stroke="currentColor" strokeWidth=".7" opacity=".45"/>
      <g clipPath={`url(#court-clip-${card.id.replace(/[^a-zA-Z0-9_-]/g, '')})`}>
        <path d="M50 38 L50 115" stroke="#a98c59" strokeWidth="1" strokeDasharray="2 2" opacity=".65"/>
        <path d="M18 49 Q7 75 18 103 M82 49 Q93 75 82 103" fill="none" stroke="currentColor" strokeWidth="2" opacity=".65"/>
        <g transform="translate(50 76)">
          <path d="M-29 39 Q-28 17 -12 14 L-7 8 L7 8 L12 14 Q28 17 29 39 Z" fill={card.rank === 'Q' ? '#174c43' : card.rank === 'K' ? '#8b2934' : '#214a79'} stroke="#17251d" strokeWidth="1.4"/>
          <path d="M-12 14 L0 28 L12 14" fill="none" stroke="#d9b76f" strokeWidth="3"/>
          <path d="M-7 10 L0 25 L7 10" fill="#f0d8a5" stroke="#8d6c3e" strokeWidth=".8"/>
          <path d="M-8 -8 Q-12 -22 0 -25 Q12 -22 8 -8 L7 6 L-7 6 Z" fill="#e7bd8b" stroke="#37271d" strokeWidth="1.2"/>
          <path d="M-9 -13 Q-15 -27 0 -29 Q15 -27 9 -13 L7 -18 Q0 -24 -7 -17 Z" fill={card.rank === 'Q' ? '#7b2635' : '#263b66'} stroke="#17251d" strokeWidth="1"/>
          <path d="M-6 -8 Q0 -5 6 -8" fill="none" stroke="#6d3828" strokeWidth="1"/>
          <circle cx="-3" cy="-12" r="1" fill="#17251d"/><circle cx="3" cy="-12" r="1" fill="#17251d"/>
          {card.rank === 'K' && <path d="M-7 -4 Q0 9 7 -4 L5 8 Q0 15 -5 8 Z" fill="#4a2b20" stroke="#2c2119" strokeWidth=".8"/>}
          {card.rank === 'Q' && <path d="M-10 -19 Q-19 -9 -13 12 M10 -19 Q19 -9 13 12" fill="none" stroke="#8a4a2c" strokeWidth="3" strokeLinecap="round"/>}
          {card.rank === 'J' && <path d="M5 -25 Q16 -39 18 -24 Q11 -18 7 -14 M0 -26 Q-5 -38 -11 -31" fill="none" stroke="#b28a45" strokeWidth="2.2" strokeLinecap="round"/>}
          <path d="M-22 31 L-15 18 L-9 33 M22 31 L15 18 L9 33" fill="none" stroke="#e2c27b" strokeWidth="1.4"/>
          <path d="M-25 39 L-22 46 M25 39 L22 46" stroke="#17251d" strokeWidth="2"/>
        </g>
        <path d="M17 57 l5 -5 l5 5 l-5 5 Z M78 57 l5 -5 l5 5 l-5 5 Z M17 95 l5 -5 l5 5 l-5 5 Z M78 95 l5 -5 l5 5 l-5 5 Z" fill="#c49d59" stroke="#6d5737" strokeWidth=".6"/>
      </g>
      <text x="50" y="126" textAnchor="middle" className="court-name">{card.rank === 'J' ? 'JACK' : card.rank === 'Q' ? 'QUEEN' : 'KING'}</text>
      <text x="50" y="139" textAnchor="middle" className="court-suit">{glyph}</text>
    </g> : card.rank === 'A' ? <text x="50" y="91" textAnchor="middle" className="ace-pip">{glyph}</text> :
      pips.map(([x,y], i) => <text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="central" className="number-pip" transform={y > 75 ? `rotate(180 ${x} ${y})` : undefined}>{glyph}</text>)}
    <g transform="translate(100 150) rotate(180)">
      <text x="9" y="18" className="face-corner-rank">{card.rank}</text>
      <text x="10" y="31" className="face-corner-suit">{glyph}</text>
    </g>
    <text x="88" y="143" textAnchor="end" className="card-index">{index + 1}</text>
  </svg>;
}

let gameAudioContext: AudioContext | null = null;
function playGameSound(kind: 'select' | 'card' | 'deal' | 'challenge' | 'turn' | 'toggle', volume: number): void {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass || volume <= 0) return;
    if (!gameAudioContext) gameAudioContext = new AudioContextClass();
    if (gameAudioContext.state === 'suspended') void gameAudioContext.resume();
    const patterns: Record<typeof kind, number[]> = { select:[520], card:[360,520], deal:[420,560,720], challenge:[620,440,300], turn:[660,820], toggle:[520,680] };
    const ctx = gameAudioContext;
    patterns[kind].forEach((frequency,index) => {
      const start = ctx.currentTime + index * 0.085;
      const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
      oscillator.type = kind === 'challenge' ? 'triangle' : 'sine'; oscillator.frequency.setValueAtTime(frequency,start);
      gain.gain.setValueAtTime(0.0001,start); gain.gain.exponentialRampToValueAtTime(Math.max(0.0002,volume*0.11),start+0.012); gain.gain.exponentialRampToValueAtTime(0.0001,start+0.13);
      oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(start); oscillator.stop(start+0.15);
    });
  } catch { /* Audio is optional; gameplay must never depend on it. */ }
}

function VideoTile({ name, stream, local = false, muted = false, cameraEnabled = true, status = 'connected' }: { name: string; stream?: MediaStream | null; local?: boolean; muted?: boolean; cameraEnabled?: boolean; status?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream ?? null;
      if (stream) void videoRef.current.play().catch(() => undefined);
    }
  }, [stream]);
  return <div className={`video-tile ${local ? 'is-local' : ''}`}>
    {stream && <video ref={videoRef} className={!cameraEnabled ? 'audio-only-video' : ''} autoPlay playsInline muted={muted} />}
    {(!stream || !cameraEnabled) && <div className="video-avatar">{name.slice(0,1).toUpperCase()}</div>}
    <div className="video-tile-meta"><span>{name}{local ? ' · YOU' : ''}</span><small>{status}</small></div>
  </div>;
}

function VideoChat({ roomCode, players, clientSocket, clientPlayerId }: { roomCode: string; players: PublicGameSnapshot['players']; clientSocket: Socket | null; clientPlayerId: string | null }) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [mediaJoined, setMediaJoined] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [peerMedia, setPeerMedia] = useState<Record<string, { cameraEnabled: boolean; microphoneEnabled: boolean }>>({});
  const [peerStatus, setPeerStatus] = useState<Record<string, string>>({});
  const [mediaError, setMediaError] = useState('');
  const peersRef = useRef(new Map<string, RTCPeerConnection>());
  const pendingIceRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  const peerPlayerIdsRef = useRef(new Map<string, string>());
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const dragOriginRef = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null);

  function sendSignal(to: string, payload: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    clientSocket?.emit('rtc:signal', { to, ...payload });
  }
  function createPeer(peerId: string, stream: MediaStream): RTCPeerConnection {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing;
    const iceServers: RTCIceServer[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ];
    // Optional TURN credentials are supplied by the deployment environment, never committed.
    if (import.meta.env.VITE_TURN_URL) {
      iceServers.push({
        urls: import.meta.env.VITE_TURN_URL,
        username: import.meta.env.VITE_TURN_USERNAME,
        credential: import.meta.env.VITE_TURN_CREDENTIAL
      });
    }
    const pc = new RTCPeerConnection({ iceServers });
    peersRef.current.set(peerId, pc);
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    pc.onicecandidate = (event) => { if (event.candidate) sendSignal(peerId, { candidate: event.candidate.toJSON() }); };
    pc.ontrack = (event) => {
      const incoming = event.streams[0];
      if (incoming) { const playerId = peerPlayerIdsRef.current.get(peerId) ?? peerId; setRemoteStreams((current) => ({ ...current, [playerId]: incoming })); }
    };
    pc.onconnectionstatechange = () => setPeerStatus((current) => ({ ...current, [peerId]: pc.connectionState }));
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') setPeerStatus((current) => ({ ...current, [peerId]: 'connection failed' }));
    };
    return pc;
  }
  async function acceptSignal(message: { from: string; playerId?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    if (message.playerId) peerPlayerIdsRef.current.set(message.from, message.playerId);
    const stream = localStreamRef.current;
    if (!stream) return;
    let pc = peersRef.current.get(message.from);
    if (!pc) pc = createPeer(message.from, stream);
    if (message.description) {
      await pc.setRemoteDescription(new RTCSessionDescription(message.description));
      const queued = pendingIceRef.current.get(message.from) ?? [];
      for (const candidate of queued) await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
      pendingIceRef.current.delete(message.from);
      if (message.description.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal(message.from, { description: pc.localDescription?.toJSON() });
      }
    } else if (message.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(message.candidate)).catch(() => undefined);
      else pendingIceRef.current.set(message.from, [...(pendingIceRef.current.get(message.from) ?? []), message.candidate]);
    }
  }
  async function joinVideo(includeVideo = true) {
    if (!clientSocket || mediaJoined) return;
    setMediaError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Camera access requires HTTPS or localhost and a supported browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: includeVideo ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' } : false, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCameraEnabled(includeVideo);
      setMicrophoneEnabled(true);
      clientSocket.emit('rtc:join', { roomCode }, async (ack: Ack) => {
        if (!ack?.ok) {
          stream.getTracks().forEach((track) => track.stop());
          localStreamRef.current = null;
          setLocalStream(null);
          setMediaError(ack?.error ?? 'Could not join video chat.');
          return;
        }
        setMediaJoined(true);
        const activePeers: Array<{ peerId: string; playerId: string }> = ack.data?.peers ?? [];
        for (const peer of activePeers) {
          const { peerId, playerId } = peer;
          if (playerId) peerPlayerIdsRef.current.set(peerId, playerId);
          const pc = createPeer(peerId, stream);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal(peerId, { description: pc.localDescription?.toJSON() });
          } catch { setPeerStatus((current) => ({ ...current, [peerId]: 'could not connect' })); }
        }
        clientSocket.emit('rtc:media-state', { cameraEnabled: includeVideo, microphoneEnabled: true });
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      setMediaError(name === 'NotAllowedError' ? 'Camera/microphone permission was denied. Allow access in your browser settings.' : name === 'NotFoundError' ? 'A camera or microphone was not found. Try JOIN AUDIO ONLY if your camera is unavailable.' : 'Could not start your camera and microphone. Check that another app is not using them.');
    }
  }
  function leaveVideo() {
    clientSocket?.emit('rtc:leave');
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    pendingIceRef.current.clear();
    peerPlayerIdsRef.current.clear();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStreams({});
    setPeerStatus({});
    setPeerMedia({});
    setMediaJoined(false);
    setCameraEnabled(true);
    setMicrophoneEnabled(true);
  }
  async function toggleCamera() {
    const next = !cameraEnabled;
    if (next && !localStreamRef.current?.getVideoTracks().length) {
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
        const track = videoOnly.getVideoTracks()[0]; const stream = localStreamRef.current ?? new MediaStream();
        stream.addTrack(track); localStreamRef.current = stream; setLocalStream(new MediaStream(stream.getTracks()));
        for (const [peerId, pc] of peersRef.current) { pc.addTrack(track, stream); const offer = await pc.createOffer(); await pc.setLocalDescription(offer); sendSignal(peerId, { description: pc.localDescription?.toJSON() }); }
      } catch { setMediaError('Could not enable the camera. Check browser camera permission.'); return; }
    }
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = next; });
    setCameraEnabled(next); clientSocket?.emit('rtc:media-state', { cameraEnabled: next, microphoneEnabled });
  }
  function toggleMicrophone() {
    const next = !microphoneEnabled;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = next; });
    setMicrophoneEnabled(next);
    clientSocket?.emit('rtc:media-state', { cameraEnabled, microphoneEnabled: next });
  }
  useEffect(() => {
    if (!clientSocket) return;
    const onSignal = (message: { from: string; playerId?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) => { void acceptSignal(message); };
    const onPeerLeft = ({ peerId }: { peerId: string }) => {
      const playerId = peerPlayerIdsRef.current.get(peerId); peerPlayerIdsRef.current.delete(peerId);
      peersRef.current.get(peerId)?.close();
      peersRef.current.delete(peerId);
      pendingIceRef.current.delete(peerId);
      setRemoteStreams((current) => { const next = { ...current }; if (playerId) delete next[playerId]; return next; });
      setPeerStatus((current) => { const next = { ...current }; delete next[peerId]; return next; });
      setPeerMedia((current) => { const next = { ...current }; delete next[peerId]; return next; });
    };
    const onMediaState = ({ peerId, cameraEnabled: cam, microphoneEnabled: mic }: { peerId: string; cameraEnabled: boolean; microphoneEnabled: boolean }) => setPeerMedia((current) => ({ ...current, [peerId]: { cameraEnabled: cam, microphoneEnabled: mic } }));
    clientSocket.on('rtc:signal', onSignal);
    clientSocket.on('rtc:peer-left', onPeerLeft);
    clientSocket.on('rtc:media-state', onMediaState);
    return () => {
      clientSocket.off('rtc:signal', onSignal);
      clientSocket.off('rtc:peer-left', onPeerLeft);
      clientSocket.off('rtc:media-state', onMediaState);
      leaveVideo();
    };
  }, [clientSocket, roomCode]);
  const remotePlayers = players.filter((player) => player.id !== clientPlayerId && remoteStreams[player.id]);
  const activeNames = players.filter((player) => player.id !== clientPlayerId);
  function startPanelDrag(event: ReactPointerEvent<HTMLDivElement>) { event.currentTarget.setPointerCapture(event.pointerId); dragOriginRef.current = { pointerX: event.clientX, pointerY: event.clientY, x: dragOffset.x, y: dragOffset.y }; }
  function movePanelDrag(event: ReactPointerEvent<HTMLDivElement>) { const origin = dragOriginRef.current; if (!origin) return; setDragOffset({ x: Math.max(-220, Math.min(220, origin.x + event.clientX - origin.pointerX)), y: Math.max(-180, Math.min(360, origin.y + event.clientY - origin.pointerY)) }); }
  function stopPanelDrag() { dragOriginRef.current = null; }
  return <section className="video-chat-panel" aria-label="Live player video chat" style={{ transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)` }}>
    <div className="video-chat-heading"><div className="video-drag-handle" onPointerDown={startPanelDrag} onPointerMove={movePanelDrag} onPointerUp={stopPanelDrag} onPointerCancel={stopPanelDrag} title="Drag to move webcam panel">⠿ DRAG PANEL</div><div><span className="eyebrow">AT THE TABLE</span><h3>Live table chat <small>{mediaJoined ? '· CONNECTED' : '· CAMERA / MIC OFF'}</small></h3></div>
      {!mediaJoined ? <div className="video-join-options"><button className="video-join-button" onClick={() => void joinVideo(true)}>📷 JOIN VIDEO + MIC</button><button className="video-join-button audio-only" onClick={() => void joinVideo(false)}>🎤 JOIN AUDIO ONLY</button></div> : <div className="video-controls">
        <button className={cameraEnabled ? 'media-control active' : 'media-control'} onClick={toggleCamera} title="Toggle camera">{cameraEnabled ? '📷 CAMERA ON' : '🚫 CAMERA OFF'}</button>
        <button className={microphoneEnabled ? 'media-control active' : 'media-control'} onClick={toggleMicrophone} title="Toggle microphone">{microphoneEnabled ? '🎤 MIC ON' : '🔇 MIC MUTED'}</button>
        <button className={speakerEnabled ? 'media-control active' : 'media-control'} onClick={() => setSpeakerEnabled((value) => !value)} title="Toggle incoming audio">{speakerEnabled ? '🔊 SPEAKERS' : '🔈 MUTED'}</button>
        <button className="media-control leave" onClick={leaveVideo}>LEAVE VIDEO</button>
      </div>}
    </div>
    {mediaError && <p className="video-chat-error" role="alert">{mediaError}</p>}
    {mediaJoined && <div className="video-tiles">
      <VideoTile name={players.find((player) => player.id === clientPlayerId)?.username ?? 'You'} stream={localStream} local muted cameraEnabled={cameraEnabled} status={microphoneEnabled ? 'MIC LIVE' : 'MIC MUTED'} />
      {remotePlayers.map((player) => { const peerId = [...peerPlayerIdsRef.current.entries()].find(([, id]) => id === player.id)?.[0]; return <VideoTile key={player.id} name={player.username} stream={remoteStreams[player.id]} muted={!speakerEnabled} cameraEnabled={peerMedia[peerId ?? '']?.cameraEnabled ?? true} status={`${peerStatus[peerId ?? ''] ?? 'connecting'} · ${peerMedia[peerId ?? '']?.microphoneEnabled === false ? 'MIC MUTED' : 'MIC LIVE'}`} />; })}
      {activeNames.filter((player) => !remoteStreams[player.id]).map((player) => <div className="video-waiting" key={player.id}><div className="video-avatar">{player.username.slice(0,1).toUpperCase()}</div><b>{player.username}</b><small>{player.connected ? 'CAMERA NOT JOINED' : 'OFFLINE'}</small></div>)}
    </div>}
    {!mediaJoined && <p className="video-chat-hint">Choose video + mic, or join audio-only if you want to talk without turning on your camera.</p>}
  </section>;
}

export default function App() {
  const [username, setUsername] = useState('Player');
  const [theme, setTheme] = useState(() => localStorage.getItem('project420-theme') || 'classic');
  const [tableStyle, setTableStyle] = useState(() => localStorage.getItem('project420-table') || 'emerald');
  const [tableShape, setTableShape] = useState(() => localStorage.getItem('project420-shape') || 'oval');
  const [tablePrint, setTablePrint] = useState(() => localStorage.getItem('project420-print') || 'classic');
  const [background, setBackground] = useState(() => localStorage.getItem('project420-background') || 'studio');
  const [customBackground, setCustomBackground] = useState<string | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.45);
  const previousTurnId = useRef<string | null>(null);
  const audioEnabledRef = useRef(false);
  const audioVolumeRef = useRef(0.45);
  const [roomCode, setRoomCode] = useState('');
  const [publicState, setPublicState] = useState<PublicGameSnapshot | null>(null);
  const [privateState, setPrivateState] = useState<PrivateGameSnapshot | null>(null);
  const [orderedHand, setOrderedHand] = useState<Card[]>([]);
  const [message, setMessage] = useState('Create a room or join friends with a room code.');
  const [selected, setSelected] = useState<string[]>([]);
  const [newRoundRank, setNewRoundRank] = useState<Rank>('A');
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [actionAnimation, setActionAnimation] = useState<any>(null);
  const [kickReveal, setKickReveal] = useState<{ playerName: string; cards: Card[] } | null>(null);
  const orderedHandRef = useRef<Card[]>([]);
  const animationTimer = useRef<number | null>(null);
  const draggedCard = useRef(false);
  const previousWinnerId = useRef<string | null>(null);

  function connect() {
    if (!socket) {
      socket = io(SERVER);
      socket.on(EVENTS.ROOM_STATE, (state: PublicGameSnapshot) => setPublicState(state));
      socket.on('connect', () => {
        const token = localStorage.getItem(SESSION_TOKEN_KEY); if (!token || !socket) return;
        socket.emit(EVENTS.ROOM_RESUME, { sessionToken: token }, (ack: Ack) => {
          if (!ack?.ok || !ack.data?.room) { localStorage.removeItem(SESSION_TOKEN_KEY); setMessage(ack?.error ?? 'Your saved game session expired. Ask the host for a new room code.'); return; }
          setPlayerId(ack.data.playerId); setPublicState(ack.data.room); setPrivateState(ack.data.private); setOrderedHand(ack.data.private?.hand ?? []); setRoomCode(ack.data.room.roomCode);
          setUsername(ack.data.room.players.find((p: any) => p.id === ack.data.playerId)?.username ?? 'Player'); setMessage('Reconnected! Your seat and cards have been restored.');
        });
      });
      socket.on('room:removed', (payload: { message?: string }) => { localStorage.removeItem(SESSION_TOKEN_KEY); setPlayerId(null); setPublicState(null); setPrivateState(null); setOrderedHand([]); setRoomCode(''); setMessage(payload.message ?? 'The host removed you from this room.'); });
      socket.on(EVENTS.PRIVATE_STATE, (state: PrivateGameSnapshot) => {
        setPrivateState(state);
        orderedHandRef.current = state.hand;
        setOrderedHand(state.hand);
      });
      socket.on('game:challenge-result', (result) => {
        if (audioEnabledRef.current) playGameSound('challenge', audioVolumeRef.current);
        setMessage(result.truthful ? 'The claim was TRUE. Challenger collects the pile.' : 'BLUFF CAUGHT! The player who played collects the pile.');
        setActionAnimation({ kind: 'challenge-reveal', ...result });
        if (animationTimer.current) window.clearTimeout(animationTimer.current);
        animationTimer.current = window.setTimeout(() => {
          setActionAnimation({ kind: 'pile-collect', ...result });
          animationTimer.current = window.setTimeout(() => setActionAnimation(null), 2900);
        }, 1500);
      });
      socket.on('game:skip-result', (result) => {
        if (audioEnabledRef.current) playGameSound('turn', audioVolumeRef.current);
        const skipped = result.skippedPlayerName ?? 'A player';
        setMessage(`${skipped} skipped. The turn passes to the next player.`);
        setActionAnimation({ kind: 'skip', ...result, skippedName: skipped });
        if (animationTimer.current) window.clearTimeout(animationTimer.current);
        animationTimer.current = window.setTimeout(() => setActionAnimation(null), 1500);
      });
      socket.on('game:kick-reveal', (payload: { playerName: string; cards: Card[]; durationMs?: number }) => {
        setKickReveal({ playerName: payload.playerName, cards: payload.cards });
        window.setTimeout(() => setKickReveal(null), payload.durationMs ?? 2000);
      });
      socket.on('game:kick-reveal-ended', () => setKickReveal(null));
      socket.on('game:player-kicked', (payload: { playerName: string; distributedCardCount: number }) => {
        setMessage(`${payload.playerName} was kicked. ${payload.distributedCardCount} cards were redistributed among the remaining players.`);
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
      if (audioEnabled) {
        if (event === EVENTS.CARD_PLAY) playGameSound('card', audioVolume);
        else if (event === EVENTS.ROOM_START) playGameSound('deal', audioVolume);

      }
      if (ack.data?.room) {
        if (ack.data.sessionToken) localStorage.setItem(SESSION_TOKEN_KEY, ack.data.sessionToken);
        if (ack.data.playerId) setPlayerId(ack.data.playerId);
        setPublicState(ack.data.room);
        setPrivateState(ack.data.private);
        if (ack.data.private?.hand) setOrderedHand(ack.data.private.hand);
        setRoomCode(ack.data.room.roomCode);
      }
      setMessage('Connected. Game state is synchronized with the server.');
    });
  }
  function createRoom() { request(EVENTS.ROOM_CREATE, { username, challengeSeconds: 30 }); }
  function joinRoom() { request(EVENTS.ROOM_JOIN, { username, roomCode: roomCode.toUpperCase() }); }
  function toggleCard(id: string) {
    if (audioEnabled) playGameSound('select', audioVolume);
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    if (roomCode) connect().emit(EVENTS.HAND_SELECT, { roomCode, cardIds: next }, (ack: Ack) => {
      if (!ack?.ok) setMessage(ack?.error ?? 'Could not sync selected cards.');
    });
  }
  function play() { if (!roomCode || !selected.length || !publicState) return; const claimedRank = publicState.pileCount === 0 ? newRoundRank : publicState.currentRank; request(EVENTS.CARD_PLAY, { roomCode, cardIds: selected, claimedRank }); setSelected([]); }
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
  // Establish the socket on page load so a saved session can resume after a tab close/refresh.
  useEffect(() => { connect(); }, []);

  const me = publicState?.players.find((p) => p.id === playerId);
  const currentPlayer = publicState?.players.find((p) => p.id === publicState.currentPlayerId);
  // Rotate the visual seating order for each client so the local player always occupies the bottom seat.
  const displayPlayers = useMemo(() => {
    if (!publicState) return [];
    const players = publicState.players;
    const myIndex = players.findIndex((player) => player.id === playerId);
    if (myIndex <= 0) return players;
    return [...players.slice(myIndex), ...players.slice(0, myIndex)];
  }, [publicState?.players, playerId]);
  const isMyTurn = publicState?.currentPlayerId === playerId;
  const selectedCount = selected.length;
  const handIds = useMemo(() => new Set(orderedHand.map((card) => card.id)), [orderedHand]);
  useEffect(() => {
    if (privateState && privateState.hand.length !== orderedHandRef.current.length) {
      orderedHandRef.current = privateState.hand;
      setOrderedHand(privateState.hand);
    }
  }, [privateState, orderedHand.length]);
  useEffect(() => {
    const winnerId = publicState?.winnerId ?? null;
    if (winnerId && winnerId !== previousWinnerId.current) {
      previousWinnerId.current = winnerId;
      if (animationTimer.current) window.clearTimeout(animationTimer.current);
      const winnerName = publicState?.players.find((player) => player.id === winnerId)?.username ?? 'A player';
      setActionAnimation({ kind: 'win', winnerName });
      animationTimer.current = window.setTimeout(() => setActionAnimation(null), 6500);
    }
  }, [publicState?.winnerId, publicState?.players]);
  useEffect(() => {
    const currentTurn = publicState?.currentPlayerId ?? null;
    if (currentTurn && previousTurnId.current && currentTurn !== previousTurnId.current && currentTurn === playerId && audioEnabled) playGameSound('turn', audioVolume);
    previousTurnId.current = currentTurn;
  }, [publicState?.currentPlayerId, audioEnabled, audioVolume]);
  useEffect(() => {
    const backgrounds: Record<string,string> = {
      studio: 'radial-gradient(ellipse at 50% 15%, #26372d 0%, #101713 62%)',
      casino: 'linear-gradient(120deg, #071019dd, #11101bd9), url(https://images.unsplash.com/photo-1742666978255-007e0fcfc0c5?auto=format&fit=crop&w=2400&q=85)',
      cards: 'linear-gradient(120deg, #071019d9, #101713d9), url(https://images.unsplash.com/photo-1780091891244-8e6d48ce53a4?auto=format&fit=crop&w=2400&q=85)',
      velvet: 'radial-gradient(ellipse at 50% 20%, #492b43 0%, #17121d 68%)',
      city: 'radial-gradient(ellipse at 80% 15%, #183e55 0%, #0b111d 65%)',
      custom: 'linear-gradient(120deg, #071019b8, #101713b8), var(--custom-room-background)'
    };
    document.body.style.backgroundImage = backgrounds[background] ?? backgrounds.studio;
    document.body.style.backgroundSize = 'cover'; document.body.style.backgroundPosition = 'center'; document.body.style.backgroundAttachment = 'fixed';
    if (customBackground) document.body.style.setProperty('--custom-room-background', 'url("' + customBackground + '")');
  }, [background, customBackground]);
  useEffect(() => () => { if (animationTimer.current) window.clearTimeout(animationTimer.current); }, []);

  return <main className="app-shell" data-theme={theme} data-table={tableStyle} data-table-shape={tableShape} data-table-print={tablePrint}>
    <header className="topbar"><div className="brand-mark">420</div><div><div className="brand-title">PROJECT 420</div><div className="brand-subtitle">SAME FRIENDS. SAME BLUFFS. NEW TABLE.</div></div><div className="topbar-actions"><button type="button" className={appearanceOpen ? "appearance-trigger active" : "appearance-trigger"} aria-expanded={appearanceOpen} aria-controls="appearance-panel" onClick={() => setAppearanceOpen((open) => !open)}><span className="appearance-trigger-icon">⚙</span> APPEARANCE <span className="appearance-chevron">{appearanceOpen ? "▴" : "▾"}</span></button></div>{appearanceOpen && <div id="appearance-panel" className="appearance-popover"><section className="appearance-panel" aria-label="Table appearance and audio settings">
        <label>ROOM THEME
          <select value={theme} onChange={(e) => { setTheme(e.target.value); localStorage.setItem("project420-theme", e.target.value); }} aria-label="Choose room theme">
            <option value="classic">Classic Gold</option><option value="neon">Neon Night</option><option value="royal">Royal Lounge</option>
          </select>
        </label>
        <label>TABLE FELT
          <select value={tableStyle} onChange={(e) => { setTableStyle(e.target.value); localStorage.setItem("project420-table", e.target.value); }} aria-label="Choose table felt">
            <option value="emerald">Emerald Green</option><option value="midnight">Midnight Blue</option><option value="burgundy">Burgundy Red</option><option value="ocean">Ocean Teal</option><option value="forest">Forest Green</option><option value="charcoal">Charcoal Black</option><option value="violet">Amethyst Violet</option><option value="gold">Royal Gold</option>
          </select>
        </label>
        <label>TABLE SHAPE
          <select value={tableShape} onChange={(e) => { setTableShape(e.target.value); localStorage.setItem("project420-shape", e.target.value); }} aria-label="Choose table shape">
            <option value="oval">Classic Oval Poker Table</option><option value="round">Round Card Table</option><option value="rectangle">Grand Rectangular Table</option><option value="octagon">Octagon Tournament Table</option><option value="hexagon">Hexagon Club Table</option>
          </select>
        </label>
        <label>TABLE DESIGN
          <select value={tablePrint} onChange={(e) => { setTablePrint(e.target.value); localStorage.setItem("project420-print", e.target.value); }} aria-label="Choose table surface design">
            <option value="classic">Classic Felt</option><option value="diamond">Diamond Casino Pattern</option><option value="artdeco">Art Deco Lines</option><option value="stripes">Racing Stripes</option><option value="royal">Royal Emblem</option>
          </select>
        </label>
        <label>BACKGROUND
          <select value={background} onChange={(e) => { setBackground(e.target.value); localStorage.setItem("project420-background", e.target.value); setCustomBackground(null); }} aria-label="Choose background image">
            <option value="studio">Dark Studio</option><option value="casino">Casino Interior</option><option value="cards">Cards & Chips</option><option value="velvet">Velvet Lounge</option><option value="city">Midnight City</option>
          </select>
        </label>
        <label className="background-upload">CUSTOM PHOTO
          <input type="file" accept="image/*" aria-label="Upload your own background image" onChange={(event) => {
            const file = event.target.files?.[0]; if (!file) return;
            if (!file.type.startsWith("image/")) { setMessage("Please choose an image file."); return; }
            if (file.size > 5 * 1024 * 1024) { setMessage("Choose an image smaller than 5 MB."); return; }
            const reader = new FileReader(); reader.onload = () => { setCustomBackground(String(reader.result)); setBackground("custom"); setMessage("Custom background applied on this device."); }; reader.readAsDataURL(file);
          }}/>
        </label>
        <div className="audio-controls">
          <button type="button" className={audioEnabled ? "audio-toggle is-on" : "audio-toggle"} aria-pressed={audioEnabled} onClick={() => { const enabled = !audioEnabled; audioEnabledRef.current = enabled; setAudioEnabled(enabled); if (enabled) playGameSound("toggle", audioVolumeRef.current); }}>{audioEnabled ? "♫ SOUND ON" : "♪ SOUND OFF"}</button>
          <label className="volume-control">VOL <input type="range" min="0" max="1" step="0.05" value={audioVolume} onChange={(e) => { const nextVolume = Number(e.target.value); audioVolumeRef.current = nextVolume; setAudioVolume(nextVolume); }} aria-label="Game sound volume"/></label>
        </div>
      </section></div>}</header>
    {!publicState ? <section className="welcome-card"><div className="eyebrow">THE CLASSIC GAME OF TRUST & DECEPTION</div><h1>One table.<br/><em>Zero honest friends.</em></h1><p className="intro">Pull up a chair, keep your cards close, and decide who’s telling the truth.</p><label>Your name<input value={username} maxLength={24} onChange={(e) => setUsername(e.target.value)} placeholder="Enter a nickname"/></label><div className="actions"><button className="primary" disabled={busy || !username.trim()} onClick={createRoom}>Create a room</button><div className="join-row"><input value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase())} maxLength={6} placeholder="ROOM CODE"/><button disabled={busy || !username.trim() || roomCode.length !== 6} onClick={joinRoom}>Join friends</button></div></div><div className="status-line">{message}</div></section> : <>
      <div className="room-strip"><span>ROOM <b>{publicState.roomCode}</b></span><span>{publicState.players.length}/6 PLAYERS</span><span>{publicState.status.toUpperCase()}</span></div>
      {publicState.status === 'playing' && <div className={isMyTurn ? 'turn-banner is-mine' : 'turn-banner'}><span className="turn-pulse"/><strong>{isMyTurn ? 'YOUR TURN' : `${currentPlayer?.username ?? 'Player'}’S TURN`}</strong><span>{isMyTurn ? (publicState.roundDecisionPending ? 'Choose whether to continue this pile or start a new round.' : 'Play cards or call the bluff.') : 'Waiting for the active player.'}</span><b>ROUND RANK: {publicState.currentRank}</b></div>}
      <div className="game-layout">
      <div className="game-main">
      {publicState.status === 'lobby' && <section className="readiness-panel" aria-label="Player readiness">
        <div className="readiness-heading"><div><span className="eyebrow">LOBBY CHECKLIST</span><h2>Players & readiness</h2></div><span className="ready-total">{publicState.players.filter((player) => player.ready).length}/{publicState.players.length} READY</span></div>
        <ul className="readiness-list">{publicState.players.map((player) => <li key={player.id} className={player.ready ? 'is-ready' : 'not-ready'}>
          <span className="readiness-check" aria-label={player.ready ? 'Ready' : 'Not ready'}>{player.ready ? '✓' : '○'}</span>
          <span className="readiness-name">{player.username}{player.isHost ? <small>HOST</small> : null}{player.id === playerId ? <small>YOU</small> : null}</span>{me?.isHost && player.id !== playerId && <button className="remove-player-button" onClick={() => request(EVENTS.ROOM_REMOVE_PLAYER, { roomCode, playerId: player.id })}>REMOVE</button>}
          <span className="readiness-status">{player.ready ? 'READY' : 'NOT READY'}</span>
        </li>)}</ul>
        <div className="readiness-actions">
          <button className={me?.ready ? 'ready-confirmed' : 'ready-button'} disabled={busy || !!me?.ready} onClick={() => request(EVENTS.ROOM_READY, { roomCode })}>{me?.ready ? '✓ YOU ARE READY' : "I'M READY"}</button>
          {me?.isHost && <button className="primary" disabled={busy || publicState.players.length < 2 || !publicState.players.every((player) => player.ready)} onClick={() => request(EVENTS.ROOM_START, { roomCode })}>DEAL THE CARDS</button>}
        </div>
        {!publicState.players.every((player) => player.ready) && <p className="readiness-hint">Waiting for {publicState.players.filter((player) => !player.ready).length} player(s) to get ready.</p>}
      </section>}
      <section className="table-scene"><div className="table-felt" data-shape={tableShape} data-print={tablePrint}><div className="table-center"><div className="round-rank-indicator">ROUND <b>{publicState.currentRank}</b></div><div className="pile-stack"><span className="pile-count">{publicState.pileCount}</span><small>CARDS IN THE PILE</small></div>{publicState.latestClaim ? <div className="claim-label">{publicState.latestClaim.count} × {publicState.latestClaim.rank}{' '}<small>CLAIMED</small></div> : <div className="claim-label muted">THE TABLE IS CLEAR</div>}{isMyTurn && publicState.roundDecisionPending && <div className="round-decision-panel"><strong>EVERYONE ELSE PASSED</strong><span>What would you like to do with this pile?</span><button type="button" className="continue-round-button" disabled={busy} onClick={() => request(EVENTS.ROUND_CONTINUE, { roomCode })}>CONTINUE THIS ROUND · {publicState.currentRank}</button><div className="new-round-controls"><label>NEW CLAIM <select value={newRoundRank} onChange={(event) => setNewRoundRank(event.target.value as Rank)}>{RANKS.map((rank) => <option key={rank} value={rank}>{rank}</option>)}</select></label><button type="button" className="new-round-button" disabled={busy} onClick={() => { setSelected([]); request(EVENTS.ROUND_NEW, { roomCode, claimedRank: newRoundRank }); }}>CLEAR PILE & START NEW</button></div></div>}{publicState.latestClaim && publicState.latestClaim.playerId !== playerId && publicState.status === 'playing' && <button className="challenge" onClick={() => request(EVENTS.CHALLENGE, { roomCode })} disabled={busy}>CALL BLUFF</button>}{isMyTurn && publicState.status === 'playing' && !publicState.roundDecisionPending && <button className="skip-turn" onClick={() => request(EVENTS.SKIP_TURN, { roomCode })} disabled={busy}>SKIP TURN ↷</button>}</div>
        <div className="seats">{displayPlayers.map((p, i) => <div className={`seat seat-${i} ${p.id === playerId ? 'is-you' : ''}`} key={p.id}><div className="avatar">{p.username.slice(0,1).toUpperCase()}</div><b>{p.username}{p.isHost ? ' ★' : ''}</b>{me?.isHost && p.id !== playerId && <button className="seat-remove-player" onClick={() => request(EVENTS.ROOM_REMOVE_PLAYER, { roomCode, playerId: p.id })}>{publicState.status === 'playing' ? 'KICK' : 'REMOVE'}</button>}<span>{p.cardCount} cards</span><div className={`mini-hand ${p.id === playerId ? 'is-you-hand' : ''}`} aria-label={`${p.cardCount} face-down cards`}>
          {p.handSlots.map((slot, index) => {
            const total = p.handSlots.length;
            const midpoint = (total - 1) / 2;
            const spread = midpoint > 0 ? (index - midpoint) / midpoint : 0;
            // Use almost the full available fan width. A small fixed step
            // makes a 15-card hand look like only two or three cards.
            const sideSeat = i === 1 || i === 3;
            const fanWidth = sideSeat ? 178 : 245;
            const step = Math.min(sideSeat ? 10 : 14, fanWidth / Math.max(1, total - 1));
            const offsetX = (index - midpoint) * step;
            const angle = spread * Math.min(25, Math.max(9, total * 0.9));
            const drop = Math.pow(Math.abs(spread), 1.65) * Math.min(22, total * 0.85);
            // CSS owns the fan transform. Framer Motion's layout projection
            // also writes transform, which can override the per-card fan
            // transform and make the backs collapse into a stack. CSS
            // transitions animate each slot safely when the order changes.
            return <i
              key={slot}
              className={p.selectedHandSlots?.includes(slot) ? 'opponent-card-selected' : ''}
              style={{
                zIndex: index + 1,
                '--back-x': `${offsetX}px`,
                '--back-angle': `${angle}deg`,
                '--back-drop': `${drop}px`
              } as any}
            />;
          })}
        </div><small>{p.id === playerId ? (p.id === publicState.currentPlayerId ? '● YOUR TURN' : 'YOU') : p.id === publicState.currentPlayerId ? '● THEIR TURN' : p.connected ? 'CONNECTED' : 'DISCONNECTED'}</small></div>)}</div>
      </div>{actionAnimation && <div className={`action-animation ${actionAnimation.kind}`} key={`${actionAnimation.kind}-${actionAnimation.skippedPlayerId ?? actionAnimation.collectorId ?? ''}-${actionAnimation.pileCardCount ?? actionAnimation.pendingClaimPlayerId ?? ''}`}><motion.div className="action-animation-card" initial={{ opacity: 0, y: 18, scale: .88 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 20 }}>{actionAnimation.kind === 'win' ? <div className="winner-celebration"><div className="winner-crown">♛</div><strong>{actionAnimation.winnerName} WINS!</strong><span>ZERO CARDS. PERFECT BLUFF.</span><div className="winner-confetti">{['🎉','🃏','✨','🏆','🎊','⭐','🎉','🃏','✨','🏆'].map((emoji, index) => <motion.i key={index} initial={{ opacity: 0, y: 30, x: 0, rotate: 0 }} animate={{ opacity: [0,1,0], y: [-10,-110-(index%3)*30], x: [(index-4.5)*8,(index-4.5)*32], rotate: [0,(index%2?1:-1)*75] }} transition={{ duration: 2.1, delay: index*.09 }}>{emoji}</motion.i>)}</div><small>THE TABLE HAS A NEW LEGEND</small></div> : actionAnimation.kind === 'skip' ? <><strong>TURN SKIPPED</strong><span>{actionAnimation.skippedName} passed the turn</span><b>→ NEXT PLAYER</b></> : actionAnimation.kind === 'challenge-reveal' ? <><strong>{actionAnimation.truthful ? 'CLAIM WAS TRUE' : 'BLUFF CAUGHT!'}</strong><span>Revealed cards</span><div className="revealed-cards">{(actionAnimation.revealedCards ?? []).map((card: Card) => <div className={`revealed-card ${card.suit === 'hearts' || card.suit === 'diamonds' ? 'red' : ''}`} key={card.id}><b>{card.rank}</b><span>{SUIT_GLYPHS[card.suit]}</span></div>)}</div></> : <div className="pile-party">
          <motion.div className="laughing-face" initial={{ scale: 0, rotate: -25 }} animate={{ scale: [0, 1.2, 1], rotate: [-25, 12, -8, 0], y: [12, -10, 0] }} transition={{ duration: .75, ease: 'easeOut' }}>😂</motion.div>
          <strong>{actionAnimation.collectorName ?? publicState.players.find((player) => player.id === actionAnimation.collectorId)?.username ?? 'PLAYER'} GOT THE WHOLE PILE!</strong>
          <span>{actionAnimation.pileCardCount} cards! Ouch… someone's hand just got HUGE.</span>
          <div className="laughing-caption">HAHAHAHA! BET YOU DIDN'T SEE THAT COMING!</div>
          <div className="flying-card-backs">{Array.from({ length: Math.min(12, actionAnimation.pileCardCount ?? 0) }, (_, index) => <motion.i key={index} initial={{ y: -30, x: (index - 5.5) * 3, rotate: -8 + index * 1.4, opacity: 0, scale: .55 }} animate={{ y: [ -30, 8 + (index % 3) * 8, 42 + (index % 4) * 5 ], x: [ (index - 5.5) * 3, (index - 5.5) * 15, (index - 5.5) * 25 ], rotate: [ -8 + index * 1.4, (index - 5.5) * 13, (index - 5.5) * 19 ], opacity: [0, 1, 1], scale: [ .55, 1, .88 ] }} transition={{ duration: 1.05, delay: index * .045, ease: 'easeOut' }} />)}</div>
          <div className="party-confetti" aria-hidden="true">{['🤣','😂','🃏','💀','🤣','😂'].map((emoji, index) => <motion.i key={index} initial={{ opacity: 0, y: 12, x: 0, rotate: 0 }} animate={{ opacity: [0, 1, 0], y: [-5, -48 - (index % 3) * 13], x: [(index - 2.5) * 13, (index - 2.5) * 34], rotate: [0, (index % 2 ? 1 : -1) * 35] }} transition={{ duration: 1.2, delay: .15 + index * .08 }}>{emoji}</motion.i>)}</div>
        </div>}</motion.div></div>}</section>

      {privateState && publicState.status === 'playing' && <section className="hand-panel"><div className="hand-heading"><div><div className="eyebrow">YOUR HAND</div><h2>{orderedHand.length} cards <span>· drag cards to arrange them your way</span></h2><div className="hand-tip">Grab a card and move it left or right. Your opponents see the card backs rearrange.</div></div><div className="play-controls">{publicState.pileCount === 0 ? <label className="claim-rank-select">CLAIM <select value={newRoundRank} onChange={(event) => setNewRoundRank(event.target.value as Rank)} aria-label="Choose claimed rank">{RANKS.map((rank) => <option key={rank} value={rank}>{rank}</option>)}</select></label> : <div className="round-rank-chip">CLAIM <b>{publicState.currentRank}</b></div>}<button className="primary" disabled={!selectedCount || !isMyTurn || busy || publicState.roundDecisionPending} onClick={play}>Play {selectedCount || ''} cards</button></div></div>
        <Reorder.Group axis="x" values={orderedHand} onReorder={(next) => { orderedHandRef.current = next; setOrderedHand(next); }} className="hand-cards" as="div" style={{ '--hand-count': orderedHand.length } as CSSProperties}>
          {orderedHand.map((card, index) => {
            const midpoint = (orderedHand.length - 1) / 2;
            const spread = midpoint > 0 ? (index - midpoint) / midpoint : 0;
            const fanAngle = spread * Math.min(15, Math.max(5, orderedHand.length * 0.55));
            const fanDrop = Math.pow(Math.abs(spread), 1.55) * Math.min(24, orderedHand.length * 0.85);
            return <Reorder.Item key={card.id} value={card} as="div" drag="x" dragElastic={0.12} dragMomentum={false} onDragStart={() => { draggedCard.current = true; setDraggingId(card.id); }} onDragEnd={() => { window.setTimeout(() => { draggedCard.current = false; setDraggingId(null); }, 100); const finalOrder = orderedHandRef.current; if (handIds.has(card.id)) commitHandOrder(finalOrder); }} className="card-slot" style={{ zIndex: draggingId === card.id ? 500 : selected.includes(card.id) ? 300 : index, flexBasis: `clamp(30px, ${Math.min(56, 1160 / Math.max(1, orderedHand.length))}px, 56px)`, width: `clamp(30px, ${Math.min(56, 1160 / Math.max(1, orderedHand.length))}px, 56px)` }}>
              <button type="button" className={`playing-card ${selected.includes(card.id) ? 'selected' : ''}`} style={{ '--fan-angle': `${fanAngle}deg`, '--fan-y': `${fanDrop}px` } as CSSProperties} onClick={() => { if (!draggedCard.current) toggleCard(card.id); }} aria-label={`${card.rank} of ${card.suit}${selected.includes(card.id) ? ', selected' : ''}`}><CardFace card={card} index={index} /></button>
            </Reorder.Item>;
          })}
        </Reorder.Group>
        <div className="hand-tools"><span>{selectedCount ? `${selectedCount} selected` : 'No cards selected'} · {isMyTurn ? 'Your turn' : 'Waiting for your turn'}</span><div><button disabled={!orderedHand.length} onClick={() => moveCardBy(orderedHand[0]?.id, 1)}>Nudge first →</button><button disabled={!orderedHand.length} onClick={() => moveCardBy(orderedHand[orderedHand.length - 1]?.id, -1)}>← Nudge last</button></div></div>
        <p className="hint">Drag with your mouse or finger to reorder. Click cards to select them for a play. New cards are added to the end of your hand.</p>
      </section>}
      {publicState.status === 'finished' && <div className="status-line winner-status">Winner: {publicState.players.find((player) => player.id === publicState.winnerId)?.username ?? 'Game finished'}</div>}
      </div>
      <aside className="game-sidebar" aria-label="Video chat sidebar">
        <VideoChat key={publicState.roomCode} roomCode={publicState.roomCode} players={publicState.players} clientSocket={socket} clientPlayerId={playerId} />
      </aside>
      </div>
    </>}
    {kickReveal && <div className="kick-reveal-overlay" role="status" aria-live="polite"><motion.div className="kick-reveal-card" initial={{ opacity: 0, scale: .7, y: 24 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .85 }}><span className="eyebrow">KICKED PLAYER'S LEFTOVER CARDS</span><h2>{kickReveal.playerName} · BURNED CARDS</h2><div className="kick-reveal-cards">{kickReveal.cards.map((card, index) => <motion.div key={card.id} initial={{ rotate: (index - (kickReveal.cards.length - 1) / 2) * 8, y: 24 }} animate={{ rotate: (index - (kickReveal.cards.length - 1) / 2) * 5, y: 0 }} className={`kick-reveal-playing-card ${card.suit === 'hearts' || card.suit === 'diamonds' ? 'red' : ''}`}><b>{card.rank}</b><span>{SUIT_GLYPHS[card.suit]}</span></motion.div>)}</div><small>These cards are removed from the game.</small></motion.div></div>}
    <footer><span>PROJECT 420</span><span>PLAY THE PLAYER, NOT JUST THE CARDS.</span></footer>
  </main>;
}
