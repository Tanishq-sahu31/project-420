import { randomBytes, randomUUID } from 'node:crypto';
import type { Card, Rank, PublicGameSnapshot, PrivateGameSnapshot } from '@project420/shared';
import { createDeck, secureShuffle } from './deck.js';
import { distributeCards } from './distribution.js';
import type { GamePlayer, GameRoom, PlayedBatch } from './types.js';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generateRoomCode(length = 6): string {
  const bytes = randomBytes(length);
  return [...bytes].map((b) => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join('');
}
export function createPlayer(username: string, id: string = randomUUID()): GamePlayer {
  return { id, username: username.trim().slice(0, 24), hand: [], handOrder: [], selectedCardIds: [], ready: false, connected: true, sessionToken: randomBytes(32).toString('hex') };
}
export function createRoom(host: GamePlayer, code = generateRoomCode(), challengeSeconds = 10): GameRoom {
  if (challengeSeconds < 5 || challengeSeconds > 30) throw new Error('Challenge duration must be between 5 and 30 seconds');
  return { code, hostId: host.id, status: 'lobby', players: [host], currentPlayerId: null, discardPile: [], latestBatch: null, challengeEndsAt: null, challengeSeconds, currentRank: 'A', lastPlayerWhoPlayedId: null, skippedPlayerIds: [], roundDecisionPending: false, winnerId: null, turnDirection: 1, createdAt: Date.now() };
}
export function addPlayer(room: GameRoom, player: GamePlayer): void {
  if (room.status !== 'lobby') throw new Error('Game has already started');
  if (room.players.length >= 6) throw new Error('Room is full');
  if (room.players.some((p) => p.id === player.id)) throw new Error('Player is already in this room');
  room.players.push(player);
}
export function setReady(room: GameRoom, playerId: string, ready: boolean): void {
  requirePlayer(room, playerId).ready = ready;
}
export function startGame(room: GameRoom, startingPlayerId?: string): void {
  if (room.status !== 'lobby') throw new Error('Room is not in the lobby');
  if (room.players.length < 2) throw new Error('At least 2 players are required');
  if (room.players.some((p) => !p.ready)) throw new Error('All players must be ready');
  distributeCards(secureShuffle(createDeck()), room.players);
  room.status = 'playing';
  room.currentPlayerId = startingPlayerId && room.players.some((p) => p.id === startingPlayerId) ? startingPlayerId : room.players[0].id;
}
export function setSelectedCards(room: GameRoom, playerId: string, cardIds: string[]): void {
  if (room.status !== 'playing') throw new Error('Game is not active');
  if (cardIds.length > 52 || new Set(cardIds).size !== cardIds.length) throw new Error('Invalid selected cards');
  const player = requirePlayer(room, playerId);
  const owned = new Set(player.hand.map((card) => card.id));
  if (cardIds.some((id) => !owned.has(id))) throw new Error('You can only select cards from your own hand');
  player.selectedCardIds = [...cardIds];
}
export function reorderHand(room: GameRoom, playerId: string, orderedCardIds: string[]): void {
  const player = requirePlayer(room, playerId);
  if (room.status !== 'playing') throw new Error('Game is not active');
  if (orderedCardIds.length !== player.hand.length || new Set(orderedCardIds).size !== orderedCardIds.length) throw new Error('Invalid hand order');
  const owned = new Set(player.hand.map((c) => c.id));
  if (orderedCardIds.some((id) => !owned.has(id))) throw new Error('Hand order contains a card not owned by this player');
  player.handOrder = [...orderedCardIds];
  player.hand = orderedCardIds.map((id) => player.hand.find((c) => c.id === id)!);
}
export function playCards(room: GameRoom, playerId: string, cardIds: string[], claimedRank: Rank, now = Date.now()): void {
  assertActiveTurn(room, playerId);
  if (!cardIds.length || cardIds.length > 4 || new Set(cardIds).size !== cardIds.length) throw new Error('Play between 1 and 4 distinct cards');
  const player = requirePlayer(room, playerId);
  const selected = new Set(cardIds);
  if (cardIds.some((id) => !player.hand.some((card) => card.id === id))) throw new Error('You can only play cards from your own hand');
  if (room.roundDecisionPending) throw new Error('Choose whether to continue or start a new round first');
  if (room.discardPile.length > 0 && claimedRank !== room.currentRank) throw new Error(`This round requires ${room.currentRank}. You cannot claim ${claimedRank}.`);
  acceptPendingWinner(room);
  if (room.status !== 'playing') return;
  // The player after the latest play may either challenge that play or continue
  // by playing cards. Playing continues the pile and replaces the pending claim.
  // The previous claim is then accepted implicitly (no challenge was called).
  if (room.discardPile.length === 0) room.currentRank = claimedRank;
  const cards = player.hand.filter((card) => selected.has(card.id));
  player.hand = player.hand.filter((card) => !selected.has(card.id));
  player.handOrder = player.handOrder.filter((id) => !selected.has(id));
  player.selectedCardIds = [];
  room.discardPile.push(...cards);
  room.latestBatch = { playerId, cards, claimedRank, createdAt: now };
  room.challengeEndsAt = now + room.challengeSeconds * 1000;
  room.lastPlayerWhoPlayedId = playerId;
  room.skippedPlayerIds = [];
  room.roundDecisionPending = false;
  // Give the next player the choice: call bluff on this batch, or play and
  // thereby accept it. This is what allows normal turn progression.
  room.currentPlayerId = nextPlayer(room, playerId);
}
export type SkipTurnResult = { skippedPlayerId: string; skippedPlayerName: string; nextPlayerId: string };
export function skipTurn(room: GameRoom, playerId: string): SkipTurnResult {
  assertActiveTurn(room, playerId);
  if (room.roundDecisionPending) throw new Error('Choose whether to continue or start a new round first');
  if (room.lastPlayerWhoPlayedId === playerId && room.discardPile.length > 0) throw new Error('You must play cards or start a new round after everyone else passes');
  acceptPendingWinner(room);
  if (room.status !== 'playing') return { skippedPlayerId: playerId, skippedPlayerName: room.players.find((p) => p.id === playerId)?.username ?? 'Player', nextPlayerId: room.currentPlayerId ?? playerId };
  const player = requirePlayer(room, playerId);
  if (room.lastPlayerWhoPlayedId && playerId !== room.lastPlayerWhoPlayedId && !room.skippedPlayerIds.includes(playerId)) {
    room.skippedPlayerIds.push(playerId);
  }
  const nextPlayerId = nextPlayer(room, playerId);
  room.currentPlayerId = nextPlayerId;
  if (room.lastPlayerWhoPlayedId && nextPlayerId === room.lastPlayerWhoPlayedId) {
    room.roundDecisionPending = room.players
      .filter((entry) => entry.id !== room.lastPlayerWhoPlayedId)
      .every((entry) => room.skippedPlayerIds.includes(entry.id));
  }
  return { skippedPlayerId: player.id, skippedPlayerName: player.username, nextPlayerId };
}
export function continueRound(room: GameRoom, playerId: string): void {
  assertActiveTurn(room, playerId);
  if (!room.roundDecisionPending || room.lastPlayerWhoPlayedId !== playerId) throw new Error('There is no round decision waiting for you');
  room.roundDecisionPending = false;
  room.skippedPlayerIds = [];
}
export function startNewRound(room: GameRoom, playerId: string, claimedRank: Rank): void {
  assertActiveTurn(room, playerId);
  if (!room.roundDecisionPending || room.lastPlayerWhoPlayedId !== playerId) throw new Error('There is no round decision waiting for you');
  room.discardPile = [];
  room.latestBatch = null;
  room.challengeEndsAt = null;
  room.currentRank = claimedRank;
  requirePlayer(room, playerId).selectedCardIds = [];
  room.lastPlayerWhoPlayedId = null;
  room.skippedPlayerIds = [];
  room.roundDecisionPending = false;
}
export type ChallengeResult = { truthful: boolean; collectorId: string; nextPlayerId: string; collectedCount: number; pileCardCount: number };
export function resolveChallenge(room: GameRoom, challengerId: string, now = Date.now()): ChallengeResult {
  if (room.status !== 'playing' || !room.latestBatch || room.challengeEndsAt === null) throw new Error('There is no challenge to resolve');
  if (now >= room.challengeEndsAt) throw new Error('The challenge window has expired');
  assertActiveTurn(room, challengerId);
  if (challengerId === room.latestBatch.playerId) throw new Error('A player cannot challenge their own play');
  const batch = room.latestBatch;
  const pileCardCount = room.discardPile.length;
  const truthful = batch.cards.every((card) => card.rank === batch.claimedRank);
  const collectorId = truthful ? challengerId : batch.playerId;
  const nextPlayerId = truthful ? batch.playerId : challengerId;
  collectPile(room, collectorId);
  room.currentPlayerId = nextPlayerId;
  room.latestBatch = null;
  room.challengeEndsAt = null;
  room.lastPlayerWhoPlayedId = null;
  room.skippedPlayerIds = [];
  room.roundDecisionPending = false;
  finishIfWinner(room);
  return { truthful, collectorId, nextPlayerId, collectedCount: room.players.find((p) => p.id === collectorId)!.hand.length, pileCardCount };
}
export function passChallengeWindow(room: GameRoom, now = Date.now()): void {
  if (!room.latestBatch || room.challengeEndsAt === null) throw new Error('There is no pending challenge window');
  if (now < room.challengeEndsAt) throw new Error('Challenge window has not expired');
  room.latestBatch = null;
  room.challengeEndsAt = null;
  finishIfWinner(room);
}
function acceptPendingWinner(room: GameRoom): void {
  const lastPlayer = room.latestBatch ? room.players.find((player) => player.id === room.latestBatch!.playerId) : undefined;
  if (room.latestBatch && lastPlayer?.hand.length === 0) {
    room.latestBatch = null;
    room.challengeEndsAt = null;
    finishIfWinner(room);
  }
}
export type RemovePlayerResult = { removedPlayerId: string; removedPlayerName: string; distributedCardCount: number; burnedCards: Card[] };
export function removePlayer(room: GameRoom, requesterId: string, targetId: string): RemovePlayerResult {
  if (requesterId !== room.hostId) throw new Error('Only the host can remove players');
  if (targetId === room.hostId) throw new Error('The host cannot remove themselves');
  const index = room.players.findIndex((player) => player.id === targetId);
  if (index < 0) throw new Error('Player is not in this room');
  const target = room.players[index];
  const nextId = room.players.length > 1 ? nextPlayer(room, targetId) : null;
  const cardsToRedistribute = room.status === 'playing' ? [...target.hand] : [];
  room.players.splice(index, 1);

  // Keep an already-played batch in the pile, but close its challenge window
  // if its author is kicked. Only cards still in the player's hand are shared.
  if (room.latestBatch?.playerId === targetId) {
    room.latestBatch = null;
    room.challengeEndsAt = null;
  }

  room.skippedPlayerIds = room.skippedPlayerIds.filter((id) => id !== targetId);
  if (room.lastPlayerWhoPlayedId === targetId) {
    room.lastPlayerWhoPlayedId = null;
    room.roundDecisionPending = false;
    room.skippedPlayerIds = [];
  }

  let burnedCards: Card[] = [];
  let distributedCardCount = 0;
  if (cardsToRedistribute.length && room.players.length) {
    // Start with the player who would have taken the next turn, then deal
    // round-robin so every remaining player gets an even share.
    const startIndex = Math.max(0, room.players.findIndex((player) => player.id === nextId));
    const recipients = [...room.players.slice(startIndex), ...room.players.slice(0, startIndex)];
    const shareableCount = cardsToRedistribute.length - (cardsToRedistribute.length % recipients.length);
    const distributed = cardsToRedistribute.slice(0, shareableCount);
    burnedCards = cardsToRedistribute.slice(shareableCount);
    distributed.forEach((card, cardIndex) => {
      const recipient = recipients[cardIndex % recipients.length];
      recipient.hand.push(card);
      recipient.handOrder = [...recipient.handOrder.filter((id) => recipient.hand.some((entry) => entry.id === id)), card.id];
      distributedCardCount += 1;
    });
    recipients.forEach((recipient) => {
      recipient.handOrder = recipient.hand.map((card) => card.id);
      recipient.selectedCardIds = recipient.selectedCardIds.filter((id) => recipient.hand.some((card) => card.id === id));
    });
  }

  if (room.currentPlayerId === targetId) room.currentPlayerId = nextId && room.players.some((player) => player.id === nextId) ? nextId : room.players[0]?.id ?? null;
  if (room.players.length < 2 && room.status === 'playing') {
    room.status = 'finished';
    room.winnerId = room.players[0]?.id ?? null;
    room.currentPlayerId = null;
  }
  finishIfWinner(room);
  return { removedPlayerId: targetId, removedPlayerName: target.username, distributedCardCount, burnedCards };
}
function collectPile(room: GameRoom, playerId: string): void {
  const player = requirePlayer(room, playerId);
  const collected = [...room.discardPile];

  // Keep the private hand and its visual order in lockstep. The pile is
  // appended (never auto-sorted), and existing cards retain their positions.
  const existingIds = new Set(player.hand.map((card) => card.id));
  const newCards = collected.filter((card) => !existingIds.has(card.id));
  player.hand.push(...newCards);
  player.handOrder = [
    ...player.handOrder.filter((id) => player.hand.some((card) => card.id === id)),
    ...newCards.map((card) => card.id)
  ];
  room.discardPile = [];
}
function finishIfWinner(room: GameRoom): void {
  const winner = room.players.find((p) => p.hand.length === 0);
  if (winner && room.challengeEndsAt === null) { room.status = 'finished'; room.winnerId = winner.id; room.currentPlayerId = null; }
}
function nextPlayer(room: GameRoom, fromPlayerId: string): string {
  const index = room.players.findIndex((p) => p.id === fromPlayerId);
  return room.players[(index + room.turnDirection + room.players.length) % room.players.length].id;
}
function assertActiveTurn(room: GameRoom, playerId: string): void {
  if (room.status !== 'playing') throw new Error('Game is not active');
  if (room.currentPlayerId !== playerId) throw new Error('It is not your turn');
}
function requirePlayer(room: GameRoom, playerId: string): GamePlayer {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) throw new Error('Player is not in this room');
  return player;
}
function completeHandOrder(player: GamePlayer): string[] {
  const handIds = new Set(player.hand.map((card) => card.id));
  const ordered = player.handOrder.filter((id, index, all) => handIds.has(id) && all.indexOf(id) === index);
  const orderedSet = new Set(ordered);
  for (const card of player.hand) {
    if (!orderedSet.has(card.id)) ordered.push(card.id);
  }
  return ordered;
}
export function publicSnapshot(room: GameRoom): PublicGameSnapshot {
  return {
    roomCode: room.code, status: room.status,
    players: room.players.map((p) => ({ id: p.id, username: p.username, avatar: p.avatar, cardCount: p.hand.length, handSlots: completeHandOrder(p).map((id) => `slot:${id}`), selectedHandSlots: completeHandOrder(p).filter((id) => p.selectedCardIds.includes(id)).map((id) => `slot:${id}`), ready: p.ready, connected: p.connected, isHost: p.id === room.hostId })),
    currentPlayerId: room.currentPlayerId, currentRank: room.currentRank, pileCount: room.discardPile.length,
    roundDecisionPending: room.roundDecisionPending, roundLeaderId: room.lastPlayerWhoPlayedId,
    latestClaim: room.latestBatch ? { playerId: room.latestBatch.playerId, rank: room.latestBatch.claimedRank, count: room.latestBatch.cards.length, createdAt: room.latestBatch.createdAt } : null,
    challengeEndsAt: room.challengeEndsAt, winnerId: room.winnerId
  };
}
export function privateSnapshot(room: GameRoom, playerId: string): PrivateGameSnapshot {
  const player = requirePlayer(room, playerId);
  const cardsById = new Map(player.hand.map((card) => [card.id, card]));
  const ordered = completeHandOrder(player)
    .map((id) => cardsById.get(id))
    .filter((card): card is NonNullable<typeof card> => Boolean(card));
  return { ...publicSnapshot(room), hand: ordered.map((card) => ({ ...card })) };
}
