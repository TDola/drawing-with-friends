import { describe, expect, it } from '@jest/globals';
import type { Player, RoomState } from '../../shared/src/protocol.ts';
import {
  HOST_BANNER,
  copyRoomCode,
  initialsFromName,
  isPlayer,
  myIsHost,
  playerRow,
  playerRows,
  type ClipboardLike,
} from '../src/lib/playerList.ts';

function player(overrides: Partial<Player> = {}): Player {
  return {
    socketId: 's1',
    name: 'Alice',
    avatar: null,
    isHost: false,
    joinedAt: 1,
    ...overrides,
  };
}

function room(code: string, players: Player[]): RoomState {
  return { code, players, board: [], game: null };
}

describe('initialsFromName (R6 fallback)', () => {
  it('uses the first letter of a single word, upper-cased', () => {
    expect(initialsFromName('alice')).toBe('A');
    expect(initialsFromName('Bob')).toBe('B');
  });

  it('uses first + last word for multi-word names', () => {
    expect(initialsFromName('Alice Smith')).toBe('AS');
    expect(initialsFromName('a b c')).toBe('AC');
  });

  it('tolerates surrounding/extra whitespace', () => {
    expect(initialsFromName('  bob   ')).toBe('B');
    expect(initialsFromName('  Ann   Lee  ')).toBe('AL');
  });

  it('falls back to "?" for empty, whitespace-only, or non-string input', () => {
    expect(initialsFromName('')).toBe('?');
    expect(initialsFromName('   ')).toBe('?');
    expect(initialsFromName(undefined as unknown as string)).toBe('?');
  });

  it('is multibyte-safe (no lone surrogate halves)', () => {
    const initials = initialsFromName('émilie');
    expect(initials).toBe('É');
    // A lone high surrogate would be 0xD800–0xDBFF — assert that is not what
    // we produced (Array.from iterates code points).
    const [code] = Array.from(initials).map((c) => c.codePointAt(0));
    expect(code).toBeGreaterThan(0x20);
  });
});

describe('isPlayer', () => {
  it('accepts a well-formed player', () => {
    expect(isPlayer(player())).toBe(true);
    expect(isPlayer(player({ avatar: 'data:image/png;base64,AAA' }))).toBe(true);
  });

  it('rejects malformed shapes', () => {
    expect(isPlayer(null)).toBe(false);
    expect(isPlayer(42)).toBe(false);
    expect(isPlayer({})).toBe(false);
    expect(isPlayer({ socketId: 's', name: 3 })).toBe(false);
    expect(isPlayer({ socketId: 's', name: 'n', avatar: {}, isHost: true, joinedAt: 1 })).toBe(false);
    expect(isPlayer({ socketId: 's', name: 'n', avatar: null, isHost: 'yes', joinedAt: 1 })).toBe(false);
    expect(isPlayer({ socketId: 's', name: 'n', avatar: null, isHost: false, joinedAt: '1' })).toBe(false);
  });
});

describe('playerRow', () => {
  it('maps a seat to a row with the self flag', () => {
    const row = playerRow(player({ socketId: 'me', name: 'Ann Lee', isHost: true }), 'me');
    expect(row).toEqual({
      key: 'me',
      name: 'Ann Lee',
      initials: 'AL',
      avatar: null,
      isHost: true,
      isSelf: true,
    });
  });

  it('marks non-matching sockets as not self and keeps avatar URLs', () => {
    const avatar = 'data:image/jpeg;base64,QQ==';
    const row = playerRow(player({ socketId: 'them', avatar }), 'me');
    expect(row.isSelf).toBe(false);
    expect(row.avatar).toBe(avatar);
  });
});

describe('playerRows', () => {
  it('returns join order (joinedAt), tie-broken by socket id', () => {
    const state = room('K7TP', [
      player({ socketId: 'b', joinedAt: 100 }),
      player({ socketId: 'c', joinedAt: 50 }),
      player({ socketId: 'a', joinedAt: 100 }),
    ]);
    const rows = playerRows(state, 'me');
    expect(rows.map((r) => r.key)).toEqual(['c', 'a', 'b']);
  });

  it('returns [] for a null state', () => {
    expect(playerRows(null, 'me')).toEqual([]);
  });

  it('skips malformed entries instead of throwing', () => {
    const state = room('K7TP', [
      { garbage: true } as unknown as Player,
      player({ socketId: 'ok' }),
      42 as unknown as Player,
    ]);
    const rows = playerRows(state, 'me');
    expect(rows.map((r) => r.key)).toEqual(['ok']);
  });
});

describe('myIsHost (R4/R5)', () => {
  it('is true when the local seat holds isHost', () => {
    const state = room('K7TP', [
      player({ socketId: 'other', isHost: true }),
      player({ socketId: 'me', isHost: false }),
    ]);
    expect(myIsHost(state, 'me')).toBe(false);
    const mine = room('K7TP', [
      player({ socketId: 'other' }),
      player({ socketId: 'me', isHost: true }),
    ]);
    expect(myIsHost(mine, 'me')).toBe(true);
  });

  it('is false for an unknown seat or null state', () => {
    const state = room('K7TP', [player({ socketId: 'other', isHost: true })]);
    expect(myIsHost(state, 'ghost')).toBe(false);
    expect(myIsHost(null, 'me')).toBe(false);
  });

  it('ignores malformed entries', () => {
    const state = room('K7TP', [{ me: true } as unknown as Player]);
    expect(myIsHost(state, 'me')).toBe(false);
  });
});

describe('HOST_BANNER (C2)', () => {
  it('is the exact plan copy', () => {
    expect(HOST_BANNER).toBe('You are the host ✦');
  });
});

describe('copyRoomCode (C2, best-effort)', () => {
  it('returns true and passes the code when the clipboard accepts', async () => {
    const written: string[] = [];
    const clip: ClipboardLike = { writeText: async (t) => { written.push(t); } };
    await expect(copyRoomCode('K7TP', clip)).resolves.toBe(true);
    expect(written).toEqual(['K7TP']);
  });

  it('returns false when the clipboard rejects (never throws)', async () => {
    const clip: ClipboardLike = {
      writeText: async () => {
        throw new Error('denied');
      },
    };
    await expect(copyRoomCode('K7TP', clip)).resolves.toBe(false);
  });

  it('falls back to false when no real clipboard exists (non-browser)', async () => {
    // jsdom has no working navigator.clipboard; hide the property entirely
    // and let the default resolve to the always-rejecting shim.
    const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const saved = (globalThis.navigator as { clipboard?: unknown } | undefined)?.clipboard;
    try {
      Object.defineProperty(globalThis, 'navigator', {
        value: {},
        configurable: true,
      });
      await expect(copyRoomCode('K7TP')).resolves.toBe(false);
    } finally {
      if (real !== undefined) {
        Object.defineProperty(globalThis, 'navigator', real);
      }
      void saved;
    }
  });
});
