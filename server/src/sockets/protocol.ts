export const EVENTS = {
  ROOM_CREATE: 'room:create', ROOM_JOIN: 'room:join', ROOM_READY: 'room:ready', ROOM_START: 'room:start',
  HAND_REORDER: 'hand:reorder', HAND_SELECT: 'hand:select', CARD_PLAY: 'card:play', CHALLENGE: 'game:challenge', SKIP_TURN: 'game:skip-turn',
  ROOM_STATE: 'room:state', PRIVATE_STATE: 'room:private-state', ERROR: 'app:error'
} as const;
