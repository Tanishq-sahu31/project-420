# PROJECT 420

A real-time, friends-and-family Bluff / 420 card game. The first implementation milestone establishes the monorepo, a server-authoritative game engine, and a Socket.IO room server. The UI and richer social features are built in subsequent milestones.

## Requirements
- Node.js 20.19+ (Node 22 LTS recommended)
- npm 10+

## Setup
```bash
npm install
cp server/.env.example server/.env
npm run dev
```
- API health: http://localhost:4000/health
- Client: http://localhost:5173

MongoDB is optional in this first milestone: live room/game state is held in memory. No permanent private hands are stored.

## Current implementation
- 2–6 player rooms with secure room codes and host/ready controls.
- Server-generated 52-card deck, cryptographic shuffle, and balanced distribution (remainder cards are dealt one each to the first players).
- Server-authoritative turn, play, challenge, pile collection, and winner logic.
- Private hand payloads are sent only to their owner. Public snapshots contain card counts and anonymous hand-slot IDs only.
- Hand reordering is synchronized as anonymous card-back slots; no rank/suit is broadcast.
- Unit tests for deck, distribution, challenge outcomes, turn ownership, and privacy snapshots.

## Important rule implemented
- If the challenged play contains any card not matching the announced rank, the player who made that play collects the entire pile and the challenger plays next.
- If every played card matches, the challenger collects the entire pile and the original player plays next.

## Development status
The browser game UI, room engine, and opt-in WebRTC camera/microphone mesh are implemented. Persistent storage, durable reconnection, TURN relay configuration, automated browser tests, and production deployment hardening remain outstanding. Do not treat the project as production-ready until those milestones and their tests are finished.


## Turn-flow fix

After a player submits cards, the server now immediately gives the next player the turn.
That player may either call bluff on the latest batch or submit cards of their own.
Submitting cards accepts the previous batch without a challenge, keeps the shared
discard pile intact, and makes the new play the latest challengeable batch.
The custom challenge outcomes remain unchanged.


## Latest patch: private hand collection + hand layout

- The server now constructs private snapshots in `handOrder` order and appends any
  missing owned cards defensively, so a pile collection cannot leave a card hidden
  because of a stale visual-order entry.
- Pile collection appends newly collected cards after the player's existing cards
  and keeps `hand` and `handOrder` synchronized.
- Added regression tests for both truthful and caught-bluff pile collection.
- The client now keeps a ref to the latest reordered hand and commits that exact
  order on drag end, avoiding stale React state during a drag.
- Refined the player's hand to use a larger, more consistent overlapping fan.
- No card identities are added to public room snapshots; opponents still receive
  anonymous card-back slots only.

After replacing the project files, run `npm install`, `npm run typecheck`,
`npm test`, then `npm run dev`.


## Live webcam and voice chat

- Camera and microphone are OFF until a player explicitly selects **JOIN VIDEO**.
- Players can independently toggle their camera, microphone, and incoming speakers, or leave video chat without leaving the card game.
- Signalling is relayed through the room's existing Socket.IO server. Media itself travels peer-to-peer using browser WebRTC.
- The first implementation uses public STUN servers and a mesh topology suitable for the current 2–6 player room size.
- Camera access requires HTTPS on deployed sites (localhost is allowed for local development). Each player must grant browser permission.
- STUN alone cannot guarantee connections through every strict NAT/firewall. For reliable public deployment, configure a TURN service and add its credentials to the WebRTC iceServers configuration. Do not expose TURN credentials in a public repository.
- Optional client TURN variables are documented in `client/.env.example`: `VITE_TURN_URL`, `VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL`. Copy the example to `client/.env` locally or configure the same variables in your frontend host's environment settings. Never commit real TURN credentials.
- No audio or video is recorded or uploaded by this feature. Media is not stored by the game server.

### Local testing

1. Pull the latest changes and run `npm install` then `npm run dev`.
2. Open the game in two or more browser windows/devices and join the same room.
3. In each client, click **JOIN VIDEO** and allow camera/microphone access.
4. Test camera, microphone, speaker mute, and **LEAVE VIDEO** independently.
5. For remote-device testing, use an HTTPS deployment; plain HTTP camera access is generally restricted to localhost.


## Play online

- **Live game:** https://project-420-4mtx.onrender.com
- **Backend API:** https://project-420-api.onrender.com
- **Backend health check:** https://project-420-api.onrender.com/health

Open the live game link, enter a display name, and create a room. Share the room code with friends so they can join from their own browsers. The backend is hosted separately from the static frontend; the frontend connects to the backend through the `VITE_SERVER_URL` setting, and the backend allows the deployed frontend origin through `CLIENT_ORIGIN`.

### Deployment notes

- Both services are hosted on Render using the repository's `render.yaml` Blueprint.
- The free backend service may spin down after inactivity, so the first request can take a little longer while it wakes up.
- The live health endpoint above can be opened to check whether the backend is responding.
- Camera and microphone use browser WebRTC and require HTTPS plus user permission. Peer-to-peer media connectivity may vary by network; a TURN relay is recommended for reliable connections across restrictive NATs/firewalls.
- This is a hobby multiplayer game deployment, not a production-hardened service. Game rooms are held in server memory and can be lost when the service restarts or sleeps.
