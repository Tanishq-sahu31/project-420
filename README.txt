PROJECT 420 — SKIP TURN + ACTION ANIMATIONS + HAND SPACING PATCH

This is a source-only patch for the current Project 420 workspace.
It intentionally does not include node_modules or environment files.

FILES TO OVERLAY
- project-420/client/src/App.tsx
- project-420/client/src/events.ts
- project-420/client/src/styles.css
- project-420/server/src/game/engine.ts
- project-420/server/src/sockets/index.ts
- project-420/server/src/sockets/protocol.ts
- project-420/server/src/tests/engine.test.ts

INSTALL
1. Stop both dev processes with Ctrl+C.
2. Back up your existing project-420 folder.
3. Extract this ZIP.
4. Copy the inner project-420 folder contents into your existing project-420 folder.
5. Allow these seven files to be replaced.
6. From the project root, run:
   npm run typecheck
   npm test
   npm run dev
7. Create a NEW room and start a new game. The server keeps rooms in memory, so a restart clears old rooms.

CHANGES
- Adds SKIP TURN for the active player. It advances to the next player without deleting the pending claim, so a later player can still challenge.
- Restricts CALL BLUFF to the active player and prevents challenging your own latest play.
- Challenge result broadcasts the challenged cards (only the latest played batch) so all players can see the reveal animation. These cards are public only after a challenge.
- Adds skip, card-reveal, and pile-collection animations.
- Uses a ref-backed latest hand order when drag ends, preventing stale React state from being sent to the server.
- Makes the card fan spacing adapt to hand size and raises the currently dragged card above its neighbours.
- Adds a regression test for skip-turn behaviour.

IMPORTANT GAMEPLAY SEMANTICS
Skip means “I pass this turn without playing or challenging.” It does not clear the current pending claim. The next player may still challenge, play (accepting the previous claim), or skip. When the challenged pile is collected, the existing custom challenge rules remain unchanged.

VALIDATION NOTE
The patch was syntax-checked, but dependency installation timed out in the build environment, so full TypeScript and Vitest execution still needs to be run on the user's Windows machine.


ROUND RESET / CONTINUE RULE
- A skip does not clear the current pile or change its claimed rank.
- Every time a player plays, the consecutive-pass cycle resets.
- When every other active player skips after the most recent play, the turn returns to the last player who played.
- That player must choose to continue the same pile/rank or clear the pile and start a new round with any claimed rank.
- A player cannot skip again while this decision is waiting or after choosing to continue; they must play or start a new round.
- Successfully resolving a bluff challenge collects the pile and starts a fresh pile; the next play may choose any rank.
