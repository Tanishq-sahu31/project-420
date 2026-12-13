export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Suit = typeof SUITS[number];
export type Rank = typeof RANKS[number];
export type Card = { id: string; rank: Rank; suit: Suit };
export type PlayerProfile = { id: string; username: string; avatar?: string };
export type PublicPlayer = PlayerProfile & {
  cardCount: number;
  handSlots: string[];
  selectedHandSlots: string[];
  ready: boolean;
  connected: boolean;
  isHost: boolean;
};
export type PublicGameSnapshot = {
  roomCode: string;
  status: 'lobby' | 'playing' | 'finished';
  players: PublicPlayer[];
  currentPlayerId: string | null;
  currentRank: Rank;
  pileCount: number;
  roundDecisionPending: boolean;
  roundLeaderId: string | null;
  latestClaim: { playerId: string; rank: Rank; count: number; createdAt: number } | null;
  challengeEndsAt: number | null;
  winnerId: string | null;
};
export type PrivateGameSnapshot = PublicGameSnapshot & { hand: Card[] };
export type ClientError = { code: string; message: string };
