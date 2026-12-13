import { describe, expect, it } from 'vitest';
import { createDeck, secureShuffle } from '../game/deck.js';
import { addPlayer, createPlayer, createRoom, playCards, removePlayer, continueRound, startNewRound, privateSnapshot, publicSnapshot, resolveChallenge, setReady, skipTurn, startGame } from '../game/engine.js';
import type { GameRoom } from '../game/types.js';

function startedRoom(): GameRoom {
  const players = ['A', 'B', 'C', 'D'].map((name) => createPlayer(name, name));
  const room = createRoom(players[0], 'ABC234');
  players.slice(1).forEach((p) => addPlayer(room, p));
  players.forEach((p) => setReady(room, p.id, true));
  startGame(room, 'A');
  return room;
}

describe('deck and distribution', () => {
  it('creates 52 unique cards', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => `${c.rank}-${c.suit}`)).size).toBe(52);
  });
  it('shuffles without losing or duplicating cards', () => {
    const deck = createDeck();
    const shuffled = secureShuffle(deck, () => 0);
    expect(shuffled).toHaveLength(52);
    expect(new Set(shuffled.map((c) => c.id)).size).toBe(52);
    expect(shuffled.map((c) => c.id)).not.toEqual(deck.map((c) => c.id));
  });
  it('deals all 52 cards across four players', () => {
    const room = startedRoom();
    expect(room.players.reduce((sum, p) => sum + p.hand.length, 0)).toBe(52);
    expect(room.players.map((p) => p.hand.length)).toEqual([13, 13, 13, 13]);
  });
});

describe('custom challenge rules', () => {
  it('when bluff is caught, the player collects and challenger plays next', () => {
    const room = startedRoom(); const original = room.players[0];
    const card = original.hand[0];
    const falseClaim = card.rank === 'K' ? 'Q' : 'K';
    room.currentRank = falseClaim;
    playCards(room, 'A', [card.id], falseClaim, 1000);
    const result = resolveChallenge(room, 'B', 2000);
    expect(result.truthful).toBe(false);
    expect(result.collectorId).toBe('A');
    expect(result.nextPlayerId).toBe('B');
    expect(original.hand.some((c) => c.id === card.id)).toBe(true);
  });
  it('when claim is truthful, challenger collects and original player plays next', () => {
    const room = startedRoom(); const original = room.players[0];
    const card = original.hand[0];
    room.currentRank = card.rank;
    playCards(room, 'A', [card.id], card.rank, 1000);
    const result = resolveChallenge(room, 'B', 2000);
    expect(result.truthful).toBe(true);
    expect(result.collectorId).toBe('B');
    expect(result.nextPlayerId).toBe('A');
  });
  it('allows any other player, not only the next player, to challenge', () => {
    const room = startedRoom();
    const original = room.players[0];
    const card = original.hand[0];
    const falseClaim = card.rank === 'K' ? 'Q' : 'K';
    room.currentRank = falseClaim;
    playCards(room, 'A', [card.id], falseClaim, 1000);

    expect(room.currentPlayerId).toBe('B');
    const result = resolveChallenge(room, 'D', 2000);
    expect(result.truthful).toBe(false);
    expect(result.collectorId).toBe('A');
    expect(result.nextPlayerId).toBe('D');
  });
  it('lets the next player continue playing instead of being forced to challenge', () => {
    const room = startedRoom();
    const firstCard = room.players[0].hand[0];
    room.currentRank = 'K';
    playCards(room, 'A', [firstCard.id], 'K', 1000);

    expect(room.currentPlayerId).toBe('B');
    expect(room.challengeEndsAt).toBe(11000);

    const secondCard = room.players[1].hand[0];
    expect(() => playCards(room, 'B', [secondCard.id], 'K', 2000)).not.toThrow();

    // The second play becomes the latest challengeable batch; the pile keeps
    // both players' face-down cards.
    expect(room.currentPlayerId).toBe('C');
    expect(room.discardPile).toHaveLength(2);
    expect(room.latestBatch?.playerId).toBe('B');
    expect(room.latestBatch?.cards).toHaveLength(1);
    expect(room.challengeEndsAt).toBe(12000);
  });
});


function threePlayerJRoom(): GameRoom {
  const room = startedRoom();
  room.players = room.players.slice(0, 3);
  const cards = createDeck().slice(0, 9).map((card) => ({ ...card, rank: 'J' as const }));
  room.players[0].hand = cards.slice(0, 5);
  room.players[1].hand = cards.slice(5, 7);
  room.players[2].hand = cards.slice(7, 9);
  room.players.forEach((player) => { player.handOrder = player.hand.map((card) => card.id); });
  room.currentPlayerId = 'A';
  room.currentRank = 'J';
  return room;
}

describe('consecutive skips and round choice', () => {
  it('offers the last player a decision after every other player skips (A plays, B skips, C skips)', () => {
    const room = threePlayerJRoom();
    const a = room.players[0];
    playCards(room, 'A', a.hand.slice(0, 3).map((card) => card.id), 'J', 1000);
    playCards(room, 'B', [room.players[1].hand[0].id], 'J', 2000);
    skipTurn(room, 'C');
    playCards(room, 'A', [a.hand[0].id], 'J', 3000);
    skipTurn(room, 'B');
    skipTurn(room, 'C');
    expect(room.currentPlayerId).toBe('A');
    expect(room.roundDecisionPending).toBe(true);
    expect(room.discardPile).toHaveLength(5);
  });

  it('resets the pass cycle when another player plays, then offers A the decision on the next full pass', () => {
    const room = threePlayerJRoom();
    const a = room.players[0];
    const c = room.players[2];
    playCards(room, 'A', a.hand.slice(0, 2).map((card) => card.id), 'J', 1000);
    skipTurn(room, 'B');
    playCards(room, 'C', [c.hand[0].id], 'J', 2000);
    playCards(room, 'A', [a.hand[0].id], 'J', 3000);
    skipTurn(room, 'B');
    skipTurn(room, 'C');
    expect(room.currentPlayerId).toBe('A');
    expect(room.roundDecisionPending).toBe(true);
    expect(room.discardPile).toHaveLength(4);
  });

  it('lets the last player continue the same pile and rank', () => {
    const room = threePlayerJRoom();
    const a = room.players[0];
    playCards(room, 'A', a.hand.slice(0, 2).map((card) => card.id), 'J', 1000);
    skipTurn(room, 'B');
    skipTurn(room, 'C');
    continueRound(room, 'A');
    expect(() => skipTurn(room, 'A')).toThrow('You must play cards or start a new round');
    expect(room.roundDecisionPending).toBe(false);
    expect(room.currentRank).toBe('J');
    expect(room.discardPile).toHaveLength(2);
    playCards(room, 'A', [a.hand[0].id], 'J', 2000);
    expect(room.discardPile).toHaveLength(3);
    expect(room.currentPlayerId).toBe('B');
  });

  it('lets the last player clear the old pile and choose any rank for a new round', () => {
    const room = threePlayerJRoom();
    const a = room.players[0];
    playCards(room, 'A', a.hand.slice(0, 2).map((card) => card.id), 'J', 1000);
    skipTurn(room, 'B');
    skipTurn(room, 'C');
    startNewRound(room, 'A', '7');
    expect(room.roundDecisionPending).toBe(false);
    expect(room.discardPile).toHaveLength(0);
    expect(room.latestBatch).toBeNull();
    expect(room.challengeEndsAt).toBeNull();
    expect(room.currentRank).toBe('7');
    playCards(room, 'A', [a.hand[0].id], '7', 2000);
    expect(room.discardPile).toHaveLength(1);
    expect(room.latestBatch?.claimedRank).toBe('7');
  });

  it('allows a fresh rank immediately after a bluff challenge clears the pile', () => {
    const room = threePlayerJRoom();
    const a = room.players[0];
    playCards(room, 'A', [a.hand[0].id], 'J', 1000);
    const result = resolveChallenge(room, 'B', 2000);
    expect(result.truthful).toBe(true);
    expect(room.discardPile).toHaveLength(0);
    expect(room.currentPlayerId).toBe('A');
    playCards(room, 'A', [a.hand[0].id], '7', 3000);
    expect(room.currentRank).toBe('7');
    expect(room.latestBatch?.claimedRank).toBe('7');
  });

  it('rejects a different rank while the current pile is still active', () => {
    const room = threePlayerJRoom();
    const a = room.players[0];
    playCards(room, 'A', [a.hand[0].id], 'J', 1000);
    expect(() => playCards(room, 'B', [room.players[1].hand[0].id], '4', 2000)).toThrow('This round requires J');
  });

  it('declares a last-card player the winner when the next player accepts instead of challenging', () => {
    const room = startedRoom();
    const winner = room.players[0];
    const next = room.players[1];
    winner.hand = [winner.hand[0]];
    winner.handOrder = [winner.hand[0].id];
    room.currentRank = winner.hand[0].rank;
    playCards(room, winner.id, [winner.hand[0].id], room.currentRank, 1000);
    expect(room.status).toBe('playing');
    playCards(room, next.id, [next.hand[0].id], room.currentRank, 2000);
    expect(room.status).toBe('finished');
    expect(room.winnerId).toBe(winner.id);
  });
});

describe('skip turn', () => {
  it('passes the turn to the next player without changing cards or clearing the pending claim', () => {
    const room = startedRoom();
    const first = room.players[0];
    const second = room.players[1];
    const third = room.players[2];
    const played = first.hand[0];

    room.currentRank = played.rank;
    playCards(room, first.id, [played.id], played.rank, 1000);
    expect(room.currentPlayerId).toBe(second.id);
    const pileBefore = room.discardPile.map((card) => card.id);
    const secondHandBefore = second.hand.map((card) => card.id);

    const result = skipTurn(room, second.id);

    expect(result.skippedPlayerId).toBe(second.id);
    expect(result.skippedPlayerName).toBe(second.username);
    expect(result.nextPlayerId).toBe(third.id);
    expect(room.currentPlayerId).toBe(third.id);
    expect(room.discardPile.map((card) => card.id)).toEqual(pileBefore);
    expect(second.hand.map((card) => card.id)).toEqual(secondHandBefore);
    expect(room.latestBatch?.playerId).toBe(first.id);
    expect(room.challengeEndsAt).not.toBeNull();
  });

  it('rejects skipping when it is not the player’s turn', () => {
    const room = startedRoom();
    expect(() => skipTurn(room, 'B')).toThrow('It is not your turn');
  });
});

describe('pile collection updates the private hand', () => {
  it('sends every collected card face to the collector and appends them after existing cards', () => {
    const room = startedRoom();
    const original = room.players[0];
    const challenger = room.players[1];
    const originalCard = original.hand[0];
    const challengerExistingIds = challenger.hand.map((card) => card.id);

    // A truthful claim means the challenger collects the pile.
    const claimedRank = originalCard.rank;
    room.currentRank = claimedRank;
    playCards(room, original.id, [originalCard.id], claimedRank, 1000);
    const result = resolveChallenge(room, challenger.id, 2000);

    expect(result.truthful).toBe(true);
    expect(result.collectorId).toBe(challenger.id);
    const privateState = privateSnapshot(room, challenger.id);
    expect(privateState.hand).toHaveLength(challengerExistingIds.length + 1);
    expect(privateState.hand.slice(0, challengerExistingIds.length).map((card) => card.id))
      .toEqual(challengerExistingIds);
    expect(privateState.hand.at(-1)?.id).toBe(originalCard.id);
    expect(privateState.hand.at(-1)?.rank).toBe(originalCard.rank);
    expect(privateState.hand.at(-1)?.suit).toBe(originalCard.suit);
  });

  it('restores all cards to the bluffer hand when the bluff is caught', () => {
    const room = startedRoom();
    const bluffer = room.players[0];
    const challenger = room.players[1];
    const playedCard = bluffer.hand[0];
    const beforeCount = bluffer.hand.length;
    const claimedRank = playedCard.rank === 'K' ? 'Q' : 'K';

    room.currentRank = claimedRank;
    playCards(room, bluffer.id, [playedCard.id], claimedRank, 1000);
    resolveChallenge(room, challenger.id, 2000);

    const privateState = privateSnapshot(room, bluffer.id);
    expect(privateState.hand).toHaveLength(beforeCount);
    expect(privateState.hand.some((card) =>
      card.id === playedCard.id && card.rank === playedCard.rank && card.suit === playedCard.suit
    )).toBe(true);
  });
});

describe('host kick redistribution', () => {
  it("shares a kicked player's hand evenly in turn order and burns only the remainder", () => {
    const room = startedRoom();
    const kicked = room.players[1];
    const kickedCards = [...kicked.hand];
    const otherPlayers = room.players.filter((player) => player.id !== kicked.id);
    const before = new Map(otherPlayers.map((player) => [player.id, player.hand.length]));
    const result = removePlayer(room, room.hostId, kicked.id);

    expect(room.players.map((player) => player.id)).not.toContain(kicked.id);
    expect(result.distributedCardCount + result.burnedCards.length).toBe(kickedCards.length);
    expect(result.burnedCards).toHaveLength(kickedCards.length % otherPlayers.length);
    expect(result.distributedCardCount).toBe(kickedCards.length - result.burnedCards.length);
    const gains = otherPlayers.map((player) => player.hand.length - before.get(player.id)!);
    expect(Math.max(...gains) - Math.min(...gains)).toBeLessThanOrEqual(1);
    const retainedIds = room.players.flatMap((player) => player.hand.map((card) => card.id));
    expect(new Set(retainedIds).size).toBe(retainedIds.length);
    expect(kickedCards.every((card) => retainedIds.includes(card.id) || result.burnedCards.some((burned) => burned.id === card.id))).toBe(true);
  });

  it('does not redistribute cards while removing a lobby player', () => {
    const room = createRoom(createPlayer('Host', 'host'), 'LOBBY1');
    const guest = createPlayer('Guest', 'guest');
    addPlayer(room, guest);
    const result = removePlayer(room, 'host', 'guest');
    expect(result.distributedCardCount).toBe(0);
    expect(result.burnedCards).toHaveLength(0);
  });

  it('advances the turn when the kicked player was due to play', () => {
    const room = startedRoom();
    room.currentPlayerId = 'B';
    removePlayer(room, 'A', 'B');
    expect(room.currentPlayerId).toBe('C');
  });
});

describe('host moderation', () => {
  it('allows only the host to remove another player', () => {
    const room = startedRoom();
    expect(() => removePlayer(room, 'B', 'C')).toThrow('Only the host can remove players');
    removePlayer(room, 'A', 'C');
    expect(room.players.map((player) => player.id)).not.toContain('C');
  });
  it('does not allow the host to remove themselves', () => {
    const room = startedRoom();
    expect(() => removePlayer(room, 'A', 'A')).toThrow('The host cannot remove themselves');
  });
});

describe('privacy projection', () => {
  it('public card-back slots always match the real hand count if the saved order is stale', () => {
    const room = startedRoom();
    const player = room.players[0];
    // Reproduce the reported bug: the player owns 13 cards but only two
    // ordering IDs survived an earlier collection/reorder update.
    player.handOrder = player.handOrder.slice(0, 2);

    const publicPlayer = publicSnapshot(room).players.find((entry) => entry.id === player.id)!;
    expect(publicPlayer.cardCount).toBe(13);
    expect(publicPlayer.handSlots).toHaveLength(13);
    expect(new Set(publicPlayer.handSlots).size).toBe(13);
  });

  it('public state contains counts and anonymous slots, never card faces', () => {
    const room = startedRoom();
    const json = JSON.stringify(publicSnapshot(room));
    expect(json).not.toMatch(/"rank"\s*:/);
    expect(json).not.toMatch(/"suit"\s*:/);
    expect(publicSnapshot(room).players[0].cardCount).toBe(13);
    expect(publicSnapshot(room).players[0].handSlots).toHaveLength(13);
  });
});
