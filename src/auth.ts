import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from './db.js';

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Missing credentials' });
  const result = await query<{ id: string; password_hash: string }>(
    'select id, password_hash from "user" where username = $1',
    [username]
  );
  if (!result.rows[0]) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = await bcrypt.compare(password, result.rows[0].password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  (req.session as any).userId = result.rows[0].id;
  res.json({ user: { id: result.rows[0].id, username } });
});

authRouter.post('/logout', (req, res) => {
  req.session.destroy(() => res.status(204).end());
});

authRouter.get('/me', (req, res) => {
  if (!(req.session as any).userId) return res.status(401).json({ error: 'Unauthorized' });
  res.json({ user: { id: (req.session as any).userId } });
});

export function requireAuth(req: any, res: any, next: any) {
  if (!req.session?.userId) return res.status(401).json({ error: 'Unauthorized' });
  next();
}


