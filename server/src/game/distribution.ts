import type { Card } from '@project420/shared';
import type { GamePlayer } from './types.js';

/** Deals every card; remainder cards go one each to the first players. */
export function distributeCards(deck: readonly Card[], players: GamePlayer[]): void {
  if (players.length < 2 || players.length > 6) throw new Error('A game requires 2 to 6 players');
  for (const player of players) {
    player.hand = [];
    player.handOrder = [];
  }
  deck.forEach((card, index) => {
    const recipient = index % players.length;
    players[recipient].hand.push(card);
    players[recipient].handOrder.push(card.id);
  });
}
