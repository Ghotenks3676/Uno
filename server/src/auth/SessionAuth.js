import crypto from 'crypto';

// Ephemeral fallback secret generated once per server process if SESSION_SECRET is not provided.
const RUNTIME_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signPayload(encodedPayload) {
  return crypto
    .createHmac('sha256', RUNTIME_SECRET)
    .update(encodedPayload)
    .digest('base64url');
}

/**
 * Create a signed HMAC session token binding a userId and auth provider.
 */
export function createSessionToken(userId, { isDiscord = false } = {}) {
  if (!userId || typeof userId !== 'string') {
    throw new Error('userId obrigatório para gerar token de sessão');
  }
  const now = Date.now();
  const payload = {
    sub: userId,
    discord: Boolean(isDiscord),
    iat: now,
    exp: now + TOKEN_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encoded);
  return `${encoded}.${signature}`;
}

/**
 * Verify a session token using timing-safe HMAC comparison.
 * Returns { userId, isDiscord, iat, exp } or null if invalid/expired.
 */
export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(encoded));
    if (!payload || typeof payload.sub !== 'string' || !payload.sub) return null;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    return {
      userId: payload.sub,
      isDiscord: Boolean(payload.discord),
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Extract bearer token from Express request Authorization header or body/query fallback.
 */
export function extractSessionToken(req) {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const headerToken = req.headers?.['x-uno-session'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return null;
}

/**
 * Sanitize player display name (strip HTML tags / control chars, enforce length).
 */
export function sanitizePlayerName(name, fallback = 'Jogador') {
  if (typeof name !== 'string') return fallback;
  const cleaned = name
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned || fallback;
}

/**
 * Validate avatar URL (only allow Discord CDN HTTPS URLs or null).
 */
export function sanitizeAvatarUrl(avatar) {
  if (typeof avatar !== 'string' || !avatar.trim()) return null;
  const trimmed = avatar.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && parsed.hostname === 'cdn.discordapp.com') {
      return trimmed.slice(0, 512);
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Compute title from player stats.
 */
export function computePlayerTitle(user) {
  const wins = user?.gamesWon || 0;
  const biggest = user?.biggestStack || 1;
  if (biggest >= 4) return '🔥 Mestre do Empilhamento';
  if (wins >= 50) return '💎 Lenda Suprema';
  if (wins >= 30) return '👑 Lenda do +4';
  if (wins >= 15) return '⚡ Campeão de Cartas';
  if (wins >= 5) return '🃏 Estrategista Ás';
  if (wins >= 1) return '🎯 Jogador Promissor';
  return 'Iniciante no UNO';
}
