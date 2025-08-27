import express from 'express';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { json, urlencoded } from 'express';
import { pool } from './db.js';
import { ensureSchema } from './schema.js';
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
app.use(urlencoded({ extended: true }));
app.use(json({ limit: '2mb' }));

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

// capture raw body for webhook signature validation
app.use((req: any, _res, next) => {
  let data = '';
  req.setEncoding('utf8');
  req.on('data', (chunk: string) => (data += chunk));
  req.on('end', () => {
    (req as any).rawBody = data || '';
    try { req.body = data ? JSON.parse(data) : {}; } catch { req.body = {}; }
    next();
  });
});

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

// Basic root
app.get('/', (_req, res) => {
  res.type('text/plain').send('CI/CD Health Dashboard API');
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
ensureSchema()
  .then(() => {
    app.listen(port, () => {
      // eslint-disable-next-line no-console
      console.log(`Server listening on http://0.0.0.0:${port}`);
    });
  })
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error('Failed to init schema', e);
    process.exit(1);
  });


