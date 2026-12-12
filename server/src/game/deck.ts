import { randomUUID } from 'node:crypto';
import { RANKS, SUITS, type Card } from '@project420/shared';

export function createDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ id: randomUUID(), rank, suit })));
}

/** Fisher-Yates with Node's cryptographically secure random source. */
export function secureShuffle<T>(items: readonly T[], randomInt: (max: number) => number = secureRandomInt): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) throw new Error('Random source returned an invalid index');
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function secureRandomInt(max: number): number {
  // randomInt is imported dynamically only to keep the injectable test seam explicit.
  return cryptoRandomInt(max);
}
import { randomInt as cryptoRandomInt } from 'node:crypto';
