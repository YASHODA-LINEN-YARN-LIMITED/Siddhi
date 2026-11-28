import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, systemSettings } from '../db/schema.ts';

export interface AuthRequest extends Request {
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string;
    role: string;
    employeeId: number | null;
    preferredLang: string;
  };
}

// Ephemeral in-memory fallback signing key if SESSION_SECRET is not provided in env
const SESSION_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface SessionPayload {
  uid: string;
  username: string;
  exp: number;
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function signSessionToken(uid: string, username: string): string {
  const payload: SessionPayload = {
    uid,
    username,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_KEY).update(encoded).digest('base64url');
  const bufA = Buffer.from(providedSig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.uid || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getAdminAuthConfig(): Promise<{
  configured: boolean;
  username: string;
  envPasswordActive: boolean;
  storedHash: string | null;
}> {
  const envUser = process.env.ADMIN_USERNAME?.trim();
  const envPass = process.env.ADMIN_PASSWORD;
  if (envPass && envPass.length > 0) {
    return {
      configured: true,
      username: envUser || 'Admin',
      envPasswordActive: true,
      storedHash: null,
    };
  }

  const rows = await db.select().from(systemSettings);
  const uRow = rows.find((r) => r.settingKey === 'auth_admin_username');
  const hRow = rows.find((r) => r.settingKey === 'auth_admin_password_hash');

  return {
    configured: Boolean(hRow?.settingValue),
    username: uRow?.settingValue || 'Admin',
    envPasswordActive: false,
    storedHash: hRow?.settingValue || null,
  };
}

export async function verifyAdminCredentials(username: string, password: string): Promise<boolean> {
  const cfg = await getAdminAuthConfig();
  if (!cfg.configured) return false;
  if (username.trim().toLowerCase() !== cfg.username.trim().toLowerCase()) return false;

  if (cfg.envPasswordActive && process.env.ADMIN_PASSWORD) {
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD).digest();
    return crypto.timingSafeEqual(a, b);
  }

  if (!cfg.storedHash) return false;
  return verifyPasswordHash(password, cfg.storedHash);
}

export async function ensureLocalAdminUser(username: string) {
  const uid = 'local-admin';
  const safeName = username.trim() || 'Admin';
  const result = await db
    .insert(users)
    .values({
      uid,
      email: 'admin@siddhihrms.local',
      displayName: safeName,
      role: 'ADMIN',
      preferredLang: 'en',
      isActive: true,
      lastLoginAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        displayName: safeName,
        lastLoginAt: new Date(),
      },
    })
    .returning();
  return result[0];
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Please sign in with your administrator credentials.' });
  }

  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Unauthorized: Session expired or invalid. Please sign in again.' });
  }

  try {
    const [dbUser] = await db.select().from(users).where(eq(users.uid, payload.uid));
    if (!dbUser || !dbUser.isActive) {
      return res.status(401).json({ error: 'Unauthorized: Account is inactive.' });
    }

    req.dbUser = {
      id: dbUser.id,
      uid: dbUser.uid,
      email: dbUser.email,
      displayName: dbUser.displayName,
      role: dbUser.role,
      employeeId: dbUser.employeeId,
      preferredLang: dbUser.preferredLang,
    };
    next();
  } catch (error) {
    console.error('Session profile lookup failed:', error);
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
};
