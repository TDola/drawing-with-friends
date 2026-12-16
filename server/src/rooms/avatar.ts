// Avatar validation (R6). Pure module — no Socket.IO imports.
//
// R6: avatar is an optional 64×64 data URL produced by the client
// (png/jpeg/webp). The server validates mime + size (≤16 KB) and rejects
// anything else; the seat is kept without an avatar. Never log avatar data.

/** Max decoded avatar size in bytes (R6: ≤16 KB). */
export const MAX_AVATAR_BYTES = 16 * 1024;

/** The only allowed avatar mime types (R6). */
const ALLOWED_MIMES = new Set<string>(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Base64 character set. We require strict base64: the client encodes with
 * `canvas.toDataURL(...)` which always produces it. (Newlines are stripped
 * before the charset check so a wrapped payload is still accepted.)
 */
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

export type AvatarValidationReason =
  | 'not-a-string'
  | 'not-a-data-url'
  | 'bad-mime'
  | 'bad-payload'
  | 'too-large';

export type AvatarValidationResult =
  | { ok: true; dataUrl: string }
  | { ok: false; reason: AvatarValidationReason };

/**
 * Validate an avatar data URL.
 *
 * Accepted shape: `data:image/{png|jpeg|webp};base64,<strict base64>`
 * with a decoded size ≤ MAX_AVATAR_BYTES.
 *
 * The input is treated as hostile: any malformed shape is rejected with a
 * reason; this function never throws.
 */
export function validateAvatar(input: unknown): AvatarValidationResult {
  if (typeof input !== 'string' || input.length === 0) {
    return { ok: false, reason: 'not-a-string' };
  }

  const parsed = parseDataUrl(input);
  if (parsed === null) {
    return { ok: false, reason: 'not-a-data-url' };
  }

  if (!ALLOWED_MIMES.has(parsed.mime)) {
    return { ok: false, reason: 'bad-mime' };
  }

  // Strip ASCII whitespace (line-wrapping) before validating the charset.
  const payload = parsed.payload.replace(/[\t\r\n ]+/g, '');
  if (payload.length === 0 || payload.length % 4 !== 0 || !BASE64_RE.test(payload)) {
    return { ok: false, reason: 'bad-payload' };
  }

  // Cheap length bound: base64 encodes 3 bytes → 4 chars (plus up to 2
  // padding chars per group), so a payload this long can never decode to
  // ≤ MAX_AVATAR_BYTES. This avoids materialising a Buffer for hostile
  // multi-megabyte strings.
  const maxB64Len = Math.ceil(MAX_AVATAR_BYTES / 3) * 4;
  if (payload.length > maxB64Len) {
    return { ok: false, reason: 'too-large' };
  }

  const bytes = Buffer.from(payload, 'base64').length;
  if (bytes > MAX_AVATAR_BYTES) {
    return { ok: false, reason: 'too-large' };
  }

  return { ok: true, dataUrl: input };
}

interface DataUrlParts {
  mime: string;
  payload: string;
}

/**
 * Parse `data:<mime>;<params>,<payload>`; null when the shape is wrong.
 * Requires the `;base64` parameter (R6 client contract) — plain or
 * URL-encoded data URLs are not accepted.
 */
function parseDataUrl(s: string): DataUrlParts | null {
  if (!s.startsWith('data:')) {
    return null;
  }
  const comma = s.indexOf(',');
  if (comma <= 5) {
    // comma missing, or nothing between "data:" and the comma
    return null;
  }
  const header = s.slice(5, comma);
  const semi = header.indexOf(';');
  const mime = (semi === -1 ? header : header.slice(0, semi)).toLowerCase();
  if (mime.length === 0) {
    return null;
  }
  const params = semi === -1 ? '' : header.slice(semi);
  // Exactly one parameter, and it must be "base64".
  if (params !== ';base64') {
    return null;
  }
  return { mime, payload: s.slice(comma + 1) };
}

/**
 * Display fallback (R6): up to two uppercase initials from the first two
 * words of the name. Non-string or blank input yields an empty string.
 */
export function initialsFromName(name: unknown): string {
  if (typeof name !== 'string') {
    return '';
  }
  const words = name.trim().split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) {
    return '';
  }
  const initials: string[] = [];
  for (const word of words.slice(0, 2)) {
    const first = Array.from(word)[0];
    if (first !== undefined) {
      initials.push(first.toUpperCase());
    }
  }
  return initials.join('');
}
