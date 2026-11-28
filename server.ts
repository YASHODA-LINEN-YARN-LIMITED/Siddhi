import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { db } from './src/db/index.ts';
import * as s from './src/db/schema.ts';
import {
  getAdminAuthConfig,
  verifyAdminCredentials,
  hashPassword,
  signSessionToken,
  ensureLocalAdminUser,
} from './src/middleware/auth.ts';
import { siddhiRouter, biometricPublicWebhookHandler } from './server/siddhiRouter.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'SIDDHI HRMS', timestamp: new Date().toISOString() });
  });

  // Public auth status check (reports whether initial setup is needed without exposing secrets)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const cfg = await getAdminAuthConfig();
      res.json({ configured: cfg.configured });
    } catch (error) {
      console.error('GET /api/auth/status failed:', error);
      res.status(500).json({ error: 'Unable to check sign-in configuration.' });
    }
  });

  // One-time first-run admin claim (only active if no env password and no DB hash exist)
  app.post('/api/auth/setup', async (req, res) => {
    try {
      const cfg = await getAdminAuthConfig();
      if (cfg.configured) {
        return res.status(409).json({ error: 'Administrator credentials are already configured.' });
      }
      const username = String(req.body?.username || 'Admin').trim();
      const password = String(req.body?.password || '');
      if (username.length < 3 || password.length < 8) {
        return res.status(400).json({ error: 'Username (min 3 chars) and password (min 8 chars) are required.' });
      }
      const hashed = hashPassword(password);
      await db
        .insert(s.systemSettings)
        .values([
          { settingKey: 'auth_admin_username', settingValue: username, dataType: 'STRING', description: 'Primary administrator username', isEncrypted: false },
          { settingKey: 'auth_admin_password_hash', settingValue: hashed, dataType: 'SECRET', description: 'Salted scrypt password hash', isEncrypted: true },
        ])
        .onConflictDoNothing();

      const user = await ensureLocalAdminUser(username);
      const token = signSessionToken(user.uid, user.displayName);
      return res.status(201).json({ token, user });
    } catch (error) {
      console.error('POST /api/auth/setup failed:', error);
      return res.status(500).json({ error: 'Failed to initialize administrator account.' });
    }
  });

  // Username & Password Sign-In (verifies salted scrypt hash or env override server-side)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');
      if (!username || !password) {
        return res.status(400).json({ error: 'Please enter both username and password.' });
      }

      const valid = await verifyAdminCredentials(username, password);
      if (!valid) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }

      const user = await ensureLocalAdminUser(username);
      const token = signSessionToken(user.uid, user.displayName);
      return res.json({ token, user });
    } catch (error) {
      console.error('POST /api/auth/login failed:', error);
      return res.status(500).json({ error: 'Unable to complete sign-in. Please retry.' });
    }
  });

  // Public hardware webhook endpoint for Realtime/ADMS biometric terminals
  app.use('/api/biometric/webhook', (req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
  });
  app.all('/api/biometric/webhook', biometricPublicWebhookHandler);

  // Authenticated PostgreSQL HRMS API router
  app.use('/api', siddhiRouter);

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIDDHI HRMS running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
