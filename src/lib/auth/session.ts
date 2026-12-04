import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { getDbPath } from '../db/connection';
import { DEMO_USER_ID } from '../db/schema';

export const SESSION_COOKIE_NAME = 'mindora_sid';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const USER_ID_PATTERN = /^u_[a-f0-9-]{8,64}$/i;

declare global {
  var __mindora_session_secret__: string | undefined;
}

function getSessionSecret(): string {
  const envSecret = process.env.MINDORA_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  if (global.__mindora_session_secret__) {
    return global.__mindora_session_secret__;
  }

  const dbPath = getDbPath();
  if (dbPath !== ':memory:') {
    try {
      const secretPath = path.join(path.dirname(dbPath), '.session-secret');
      if (fs.existsSync(secretPath)) {
        const stored = fs.readFileSync(secretPath, 'utf8').trim();
        if (stored.length >= 32) {
          global.__mindora_session_secret__ = stored;
          return stored;
        }
      }
      const dir = path.dirname(secretPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(secretPath, generated, { mode: 0o600 });
      global.__mindora_session_secret__ = generated;
      return generated;
    } catch {
      // Fallback safely to ephemeral process secret if filesystem is read-only
    }
  }

  const ephemeral = crypto.randomBytes(32).toString('hex');
  global.__mindora_session_secret__ = ephemeral;
  return ephemeral;
}

function signUserId(userId: string): string {
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(userId)
    .digest('base64url');
  return `${userId}.${sig}`;
}

export function verifySignedUserId(token: string | undefined | null): string | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const userId = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);

  if (!userId || !sig || userId === DEMO_USER_ID || !USER_ID_PATTERN.test(userId)) {
    return null;
  }

  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(userId)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;

  return crypto.timingSafeEqual(sigBuf, expBuf) ? userId : null;
}

export function parseCookieHeader(cookieHeader: string | null | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export interface SessionResolution {
  userId: string;
  isNew: boolean;
  setCookieHeader?: string;
}

/**
 * Resolves a verified per-browser user ID from an HTTP-only HMAC-signed session cookie.
 * Issues a fresh isolated `u_<uuid>` session when no valid cookie is present.
 * Never returns `DEMO_USER_ID`, keeping synthetic seed data isolated from real users.
 */
export function resolveSessionUser(request: Request): SessionResolution {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const existingUserId = verifySignedUserId(cookies[SESSION_COOKIE_NAME]);

  if (existingUserId) {
    return {
      userId: existingUserId,
      isNew: false,
    };
  }

  const newUserId = `u_${crypto.randomUUID()}`;
  const signedToken = signUserId(newUserId);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(signedToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(request)) {
    parts.push('Secure');
  }

  return {
    userId: newUserId,
    isNew: true,
    setCookieHeader: parts.join('; '),
  };
}

export function withSessionCookie<T extends NextResponse>(
  response: T,
  session: SessionResolution
): T {
  if (session.setCookieHeader) {
    response.headers.append('Set-Cookie', session.setCookieHeader);
  }
  return response;
}
