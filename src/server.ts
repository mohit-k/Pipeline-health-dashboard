import express from 'express';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { pool } from './db.js';
import { ensureSchema, seedAdminUser } from './schema.js';
import { authRouter } from './auth.js';
import { apiRouter } from './api.js';
import { githubRouter } from './webhooks_github.js';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') || true, credentials: true }));
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
// For GitHub webhook, capture raw body BEFORE JSON parser
app.use('/api/webhooks/github', express.raw({ type: '*/*' }));
app.use(express.json({ limit: '2mb' }));

const SESSION_SECRET = process.env.SESSION_SECRET || 'dev_secret_change_me';
app.use(
  session({
    name: 'sid',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 }
  })
);

// Note: raw body for webhooks is handled at the route level

// Health endpoints
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/ready', async (_req, res) => {
  try {
    await pool.query('select 1');
    res.json({ ok: true });
  } catch (e) {
    res.status(503).json({ ok: false });
  }
});

// Basic root serves UI
app.get('/', (_req, res) => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  res.sendFile(path.join(__dirname, 'ui', 'index.html'));
});

// Routers
app.use('/api', authRouter);
app.use('/api', apiRouter);
app.use('/api', githubRouter);

// Serve static UI
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, 'ui')));

const port = Number(process.env.PORT || 3000);

async function startWithRetry(attempts = 30, delayMs = 2000) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await ensureSchema();
      await seedAdminUser();
      app.listen(port, () => {
        // eslint-disable-next-line no-console
        console.log(`Server listening on http://0.0.0.0:${port}`);
      });
      return;
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error(`Startup attempt ${i} failed, retrying in ${delayMs}ms`, e);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  // eslint-disable-next-line no-console
  console.error('Failed to initialize after retries');
  process.exit(1);
}

startWithRetry();


