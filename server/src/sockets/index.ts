import type { Server } from 'socket.io';
import { z } from 'zod';
import { createPlayer, createRoom, addPlayer, setReady, startGame, reorderHand, setSelectedCards, playCards, resolveChallenge, skipTurn, publicSnapshot, privateSnapshot } from '../game/engine.js';
import type { GameRoom } from '../game/types.js';
import { EVENTS } from './protocol.js';
import { RANKS } from '@project420/shared';

const rooms = new Map<string, GameRoom>();
const createSchema = z.object({ username: z.string().trim().min(1).max(24), challengeSeconds: z.number().int().min(5).max(30).optional() });
const joinSchema = z.object({ roomCode: z.string().trim().toUpperCase().length(6), username: z.string().trim().min(1).max(24) });
const reorderSchema = z.object({ roomCode: z.string(), cardIds: z.array(z.string()).max(52) });
const playSchema = z.object({ roomCode: z.string(), cardIds: z.array(z.string()).min(1).max(4), claimedRank: z.enum(RANKS) });
const roomSchema = z.object({ roomCode: z.string() });

export function registerSocketHandlers(io: Server): void {
  io.on('connection', (socket) => {
    socket.on(EVENTS.ROOM_CREATE, (raw, ack) => safeAck(ack, () => {
      const input = createSchema.parse(raw);
      const player = createPlayer(input.username, socket.id);
      let room: GameRoom;
      do { room = createRoom(player, undefined, input.challengeSeconds); } while (rooms.has(room.code));
      rooms.set(room.code, room); socket.data.roomCode = room.code; socket.join(room.code);
      return { room: publicSnapshot(room), private: privateSnapshot(room, player.id), sessionToken: player.sessionToken };
    }));
    socket.on(EVENTS.ROOM_JOIN, (raw, ack) => safeAck(ack, () => {
      const input = joinSchema.parse(raw); const room = rooms.get(input.roomCode);
      if (!room) throw new Error('Room not found');
      const player = createPlayer(input.username, socket.id); addPlayer(room, player);
      socket.data.roomCode = room.code; socket.join(room.code); broadcastRoom(io, room);
      return { room: publicSnapshot(room), private: privateSnapshot(room, player.id), sessionToken: player.sessionToken };
    }));
    socket.on(EVENTS.ROOM_READY, (raw, ack) => safeAck(ack, () => {
      const { room, playerId } = getRoomAndPlayer(socket); const input = roomSchema.parse(raw);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      setReady(room, playerId, true); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.ROOM_START, (raw, ack) => safeAck(ack, () => {
      const { room, playerId } = getRoomAndPlayer(socket); roomSchema.parse(raw);
      if (room.hostId !== playerId) throw new Error('Only the host can start the game');
      startGame(room); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.HAND_REORDER, (raw, ack) => safeAck(ack, () => {
      const input = reorderSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      reorderHand(room, playerId, input.cardIds); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.HAND_SELECT, (raw, ack) => safeAck(ack, () => {
      const input = reorderSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      setSelectedCards(room, playerId, input.cardIds); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.CARD_PLAY, (raw, ack) => safeAck(ack, () => {
      const input = playSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      playCards(room, playerId, input.cardIds, input.claimedRank); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.SKIP_TURN, (raw, ack) => safeAck(ack, () => {
      const input = roomSchema.parse(raw);
      const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      const result = skipTurn(room, playerId);
      io.to(room.code).emit('game:skip-result', result);
      broadcastRoom(io, room);
      return result;
    }));
    socket.on(EVENTS.CHALLENGE, (raw, ack) => safeAck(ack, () => {
      const input = roomSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      const result = resolveChallenge(room, playerId);
      const collectorName = room.players.find((player) => player.id === result.collectorId)?.username ?? 'A player';
      const animatedResult = { ...result, collectorName };
      io.to(room.code).emit('game:challenge-result', animatedResult); broadcastRoom(io, room); return animatedResult;
    }));
    socket.on('disconnect', () => {
      const code = socket.data.roomCode as string | undefined; const room = code ? rooms.get(code) : undefined;
      if (room) { const player = room.players.find((p) => p.id === socket.id); if (player) player.connected = false; broadcastRoom(io, room); }
    });
  });
}
function getRoomAndPlayer(socket: any): { room: GameRoom; playerId: string } {
  const code = socket.data.roomCode as string | undefined; const room = code ? rooms.get(code) : undefined;
  if (!room) throw new Error('You are not in a room');
  const player = room.players.find((p) => p.id === socket.id);
  if (!player) throw new Error('Player session is not valid');
  return { room, playerId: player.id };
}
function broadcastRoom(io: Server, room: GameRoom): void {
  io.to(room.code).emit(EVENTS.ROOM_STATE, publicSnapshot(room));
  for (const player of room.players) io.to(player.id).emit(EVENTS.PRIVATE_STATE, privateSnapshot(room, player.id));
}
function safeAck(ack: unknown, action: () => unknown): void {
  try { const result = action(); if (typeof ack === 'function') (ack as (value: unknown) => void)({ ok: true, data: result }); }
  catch (error) { if (typeof ack === 'function') (ack as (value: unknown) => void)({ ok: false, error: error instanceof Error ? error.message : 'Unexpected error' }); }
}
