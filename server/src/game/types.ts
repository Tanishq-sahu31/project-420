import type { Card, PlayerProfile, Rank } from '@project420/shared';

export type RoomStatus = 'lobby' | 'playing' | 'finished';
export type GamePlayer = PlayerProfile & {
  hand: Card[];
  handOrder: string[];
  selectedCardIds: string[];
  ready: boolean;
  connected: boolean;
  sessionToken: string;
};
export type PlayedBatch = { playerId: string; cards: Card[]; claimedRank: Rank; createdAt: number };
export type GameRoom = {
  code: string;
  hostId: string;
  status: RoomStatus;
  players: GamePlayer[];
  currentPlayerId: string | null;
  discardPile: Card[];
  latestBatch: PlayedBatch | null;
  challengeEndsAt: number | null;
  challengeSeconds: number;
  currentRank: Rank;
  lastPlayerWhoPlayedId: string | null;
  skippedPlayerIds: string[];
  roundDecisionPending: boolean;
  winnerId: string | null;
  turnDirection: 1 | -1;
  createdAt: number;
};
