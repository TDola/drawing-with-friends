import { describe, expect, it } from '@jest/globals';
import {
  detectMode,
  isValidHostUrl,
  isValidPlayerName,
  JOIN_PREFS_KEYS,
  loadJoinPrefs,
  NAME_MAX_LEN,
  NAME_MIN_LEN,
  readJoinPrefs,
  saveJoinPrefs,
  writeJoinPrefs,
  type JoinPrefs,
  type StorageLike,
} from '../src/composables/joinConfig.ts';

/** In-memory StorageLike double (no jsdom needed). */
function fakeStorage(seed: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(seed));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('detectMode (R2)', () => {
  it('served for localhost http dev server', () => {
    expect(detectMode({ protocol: 'http:', hostname: 'localhost', port: '5173' })).toBe('served');
  });

  it('served for 127.0.0.1', () => {
    expect(detectMode({ protocol: 'http:', hostname: '127.0.0.1', port: '8080' })).toBe('served');
  });

  it('served for an "other" LAN host the game server delivers', () => {
    expect(detectMode({ protocol: 'http:', hostname: '192.168.1.5', port: '8080' })).toBe(
      'served',
    );
  });

  it('served for https', () => {
    expect(detectMode({ protocol: 'https:', hostname: 'draw.example.com' })).toBe('served');
  });

  it('is case-insensitive about the protocol', () => {
    expect(detectMode({ protocol: 'HTTP:', hostname: 'localhost' })).toBe('served');
  });

  it('standalone for file:// pages', () => {
    expect(detectMode({ protocol: 'file:', hostname: '' })).toBe('standalone');
  });

  it('standalone for exotic protocols (data:)', () => {
    expect(detectMode({ protocol: 'data:', href: 'data:text/html,hi' })).toBe('standalone');
  });

  it('standalone when protocol is missing entirely', () => {
    expect(detectMode({})).toBe('standalone');
  });

  it('defaults to the real window.location (jsdom: http://localhost → served)', () => {
    expect(detectMode()).toBe('served');
  });
});

describe('isValidHostUrl (R2)', () => {
  it.each([
    'http://192.168.1.10:8080',
    'http://localhost',
    'http://localhost:3000',
    'https://draw.example.com',
    'https://draw.example.com/socket.io',
    '  http://host-with-padding.local:9000  ',
  ])('accepts %p', (url) => {
    expect(isValidHostUrl(url)).toBe(true);
  });

  it.each([
    '',
    '   ',
    'not a url',
    'localhost:8080', // relative — no protocol
    'http://', // no host
    'javascript:alert(1)',
    'ftp://files.example.com/x',
    'file:///C:/client/index.html',
    null,
    undefined,
    42,
    12345,
    ['http://x'],
    { href: 'http://x' },
  ])('rejects %p', (url) => {
    expect(isValidHostUrl(url)).toBe(false);
  });

  it('rejects over-long URLs without throwing', () => {
    expect(isValidHostUrl(`http://x/` + 'a'.repeat(4096))).toBe(false);
  });
});

describe('isValidPlayerName (R3)', () => {
  it('accepts 3 and 24 char names', () => {
    expect(isValidPlayerName('abc')).toBe(true);
    expect(isValidPlayerName('a'.repeat(NAME_MAX_LEN))).toBe(true);
    expect(NAME_MIN_LEN).toBe(3);
    expect(NAME_MAX_LEN).toBe(24);
  });

  it.each([
    'ab', // 2 — too short
    'a'.repeat(25), // 25 — too long
    '',
    null,
    undefined,
    3,
    [],
  ])('rejects %p', (name) => {
    expect(isValidPlayerName(name)).toBe(false);
  });
});

describe('readJoinPrefs (R2, R4, R7)', () => {
  it('reads a valid persisted config', () => {
    const storage = fakeStorage({
      [JOIN_PREFS_KEYS.hostUrl]: 'http://192.168.1.10:8080',
      [JOIN_PREFS_KEYS.name]: 'Mia',
      [JOIN_PREFS_KEYS.code]: 'AB2C',
    });
    expect(readJoinPrefs(storage)).toEqual({
      hostUrl: 'http://192.168.1.10:8080',
      name: 'Mia',
      code: 'AB2C',
    });
  });

  it('normalizes the stored code (trim + upper-case)', () => {
    const storage = fakeStorage({ [JOIN_PREFS_KEYS.code]: '  ab2c ' });
    expect(readJoinPrefs(storage).code).toBe('AB2C');
  });

  it('drops a stored host URL that is not a valid URL', () => {
    const storage = fakeStorage({ [JOIN_PREFS_KEYS.hostUrl]: 'garbage' });
    expect(readJoinPrefs(storage).hostUrl).toBe(null);
  });

  it('defaults empty entries safely', () => {
    const prefs: JoinPrefs = readJoinPrefs(fakeStorage());
    expect(prefs).toEqual({ hostUrl: null, name: '', code: '' });
  });
});

describe('writeJoinPrefs (R2, R4)', () => {
  it('persists host URL, name and normalized code', () => {
    const storage = fakeStorage();
    writeJoinPrefs(storage, {
      hostUrl: 'http://10.0.0.5:8080',
      name: 'Zoe',
      code: ' xy23 ',
    });
    expect(storage.getItem(JOIN_PREFS_KEYS.hostUrl)).toBe('http://10.0.0.5:8080');
    expect(storage.getItem(JOIN_PREFS_KEYS.name)).toBe('Zoe');
    expect(storage.getItem(JOIN_PREFS_KEYS.code)).toBe('XY23');
  });

  it('trims the stored host URL', () => {
    const storage = fakeStorage();
    writeJoinPrefs(storage, { hostUrl: '  https://draw.example.com  ' });
    expect(storage.getItem(JOIN_PREFS_KEYS.hostUrl)).toBe('https://draw.example.com');
  });

  it('removes the host URL on null or empty', () => {
    const storage = fakeStorage({ [JOIN_PREFS_KEYS.hostUrl]: 'http://old' });
    writeJoinPrefs(storage, { hostUrl: null });
    expect(storage.getItem(JOIN_PREFS_KEYS.hostUrl)).toBeNull();

    writeJoinPrefs(storage, { hostUrl: 'http://again' });
    writeJoinPrefs(storage, { hostUrl: '   ' });
    expect(storage.getItem(JOIN_PREFS_KEYS.hostUrl)).toBeNull();
  });

  it('removes the host URL when the patch value is invalid', () => {
    const storage = fakeStorage({ [JOIN_PREFS_KEYS.hostUrl]: 'http://old' });
    writeJoinPrefs(storage, { hostUrl: 'javascript:alert(1)' });
    expect(storage.getItem(JOIN_PREFS_KEYS.hostUrl)).toBeNull();
  });

  it('removes the name on empty string', () => {
    const storage = fakeStorage({ [JOIN_PREFS_KEYS.name]: 'Mia' });
    writeJoinPrefs(storage, { name: '' });
    expect(storage.getItem(JOIN_PREFS_KEYS.name)).toBeNull();
  });

  it('removes the code on whitespace-only input', () => {
    const storage = fakeStorage({ [JOIN_PREFS_KEYS.code]: 'AB2C' });
    writeJoinPrefs(storage, { code: '  ' });
    expect(storage.getItem(JOIN_PREFS_KEYS.code)).toBeNull();
  });

  it('partial patches leave untouched keys alone', () => {
    const storage = fakeStorage({
      [JOIN_PREFS_KEYS.hostUrl]: 'http://old',
      [JOIN_PREFS_KEYS.name]: 'Mia',
    });
    writeJoinPrefs(storage, { code: 'ZZ99' });
    expect(storage.getItem(JOIN_PREFS_KEYS.hostUrl)).toBe('http://old');
    expect(storage.getItem(JOIN_PREFS_KEYS.name)).toBe('Mia');
    expect(storage.getItem(JOIN_PREFS_KEYS.code)).toBe('ZZ99');
  });

  it('round-trips through readJoinPrefs', () => {
    const storage = fakeStorage();
    const patch = { hostUrl: 'http://lan:8080', name: 'Bea', code: ' k2p4 ' };
    writeJoinPrefs(storage, patch);
    expect(readJoinPrefs(storage)).toEqual({
      hostUrl: 'http://lan:8080',
      name: 'Bea',
      code: 'K2P4',
    });
  });

  it('never persists a host key (R4)', () => {
    const storage = fakeStorage();
    writeJoinPrefs(storage, { hostUrl: 'http://x', name: 'Bea', code: 'K2P4' });
    for (const key of Object.values(JOIN_PREFS_KEYS)) {
      expect(key).not.toMatch(/key/i);
    }
  });
});

describe('browser localStorage integration (jsdom)', () => {
  it('persists and re-reads through the real window.localStorage', () => {
    window.localStorage.clear();
    saveJoinPrefs({ hostUrl: 'http://10.1.2.3:8080', name: 'Ivy', code: ' m8qz ' });
    expect(loadJoinPrefs()).toEqual({
      hostUrl: 'http://10.1.2.3:8080',
      name: 'Ivy',
      code: 'M8QZ',
    });
    // clearing all three restores empty defaults
    saveJoinPrefs({ hostUrl: null, name: '', code: '' });
    expect(loadJoinPrefs()).toEqual({ hostUrl: null, name: '', code: '' });
    window.localStorage.clear();
  });

  it('survives a reload-equivalent: read after a plain window read', () => {
    window.localStorage.clear();
    saveJoinPrefs({ name: 'Jude', code: ' T4X9 ' });
    // R7: the same code+name are what a reconnect re-joins with.
    const prefs = loadJoinPrefs();
    expect(prefs.name).toBe('Jude');
    expect(prefs.code).toBe('T4X9');
    window.localStorage.clear();
  });
});
