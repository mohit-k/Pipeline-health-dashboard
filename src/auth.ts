import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from './db.js';

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Missing credentials' });
  let result = await query<{ id: string; password_hash: string }>(
    'select id, password_hash from "user" where username = $1',
    [username]
  );
  if (!result.rows[0]) {
    // Bootstrap: if no users exist, create the first user with provided creds
    const count = await query<{ count: string }>('select count(*)::int as count from "user"');
    if (Number((count.rows[0] as any).count) === 0) {
      const hash = await bcrypt.hash(password, 10);
      const created = await query<{ id: string }>(
        'insert into "user" (username, password_hash) values ($1, $2) returning id',
        [username, hash]
      );
      (req.session as any).userId = created.rows[0].id;
      return res.json({ user: { id: created.rows[0].id, username } });
    }
    return res.status(401).json({ error: 'Invalid credentials' });
  }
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


