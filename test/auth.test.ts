import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { addUser, resetUsers, UserModel } from './fakeUserModel';
import { hashToken, MAX_SESSIONS, REFRESH_TOKEN_TTL_MS, ROTATION_GRACE_MS } from '../src/services/session.service';

vi.mock('../src/models/module.user', () => ({ User: UserModel }));

const { app } = await import('../src/app');

const login = (email: string, password: string) => request(app).post('/auth/login').send({ email, password });
const refresh = (refreshToken: unknown) => request(app).post('/auth/refresh-token').send({ refreshToken });
const decode = (token: string) => jwt.verify(token, process.env.JWT_SECRET!) as Record<string, unknown>;

// Cada prueba usa un correo distinto para no compartir el contador del límite de intentos.
let counter = 0;
const uniqueEmail = () => `user${++counter}@example.com`;

describe('auth', () => {
  beforeEach(() => {
    resetUsers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('POST /auth/login', () => {
    it('returns tokens and stores only the hash of the refresh token', async () => {
      const email = uniqueEmail();
      const user = addUser({ email, idUsuario: 'andres', mustChangePassword: true });

      const res = await login(email, 'Secret123');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'success', mustChangePassword: true, idUsuario: 'andres' });
      expect(decode(res.body.token)).toMatchObject({ id: user._id, email, idUsuario: 'andres', mustChangePassword: true });
      expect(res.body.refreshToken).toMatch(/^[a-f0-9]{80}$/);

      expect(user.sessions).toHaveLength(1);
      expect(user.sessions[0].tokenHash).toBe(hashToken(res.body.refreshToken));
      expect(JSON.stringify(user.sessions)).not.toContain(res.body.refreshToken);
      expect(user.sessions[0].expiresAt.getTime()).toBeGreaterThan(Date.now() + REFRESH_TOKEN_TTL_MS - 5000);
      // Solo se escribe el campo sessions, sin validar el resto del documento.
      expect(UserModel.updateOne).toHaveBeenCalledWith({ _id: user._id }, { $set: { sessions: user.sessions } });
      expect(user.save).not.toHaveBeenCalled();
    });

    it('lets a user with legacy data that fails full validation log in and refresh', async () => {
      const email = uniqueEmail();
      const user = addUser({ email, permissions: '[ {} ]' });
      user.save.mockRejectedValue(new Error('User validation failed'));

      const res = await login(email, 'Secret123');
      expect(res.status).toBe(200);
      expect(user.sessions[0].tokenHash).toBe(hashToken(res.body.refreshToken));

      const renewed = await refresh(res.body.refreshToken);
      expect(renewed.status).toBe(200);
      expect(user.sessions[0].tokenHash).toBe(hashToken(renewed.body.refreshToken));
    });

    it('normalizes the email', async () => {
      const email = uniqueEmail();
      addUser({ email });

      const res = await login(`  ${email.toUpperCase()} `, 'Secret123');

      expect(res.status).toBe(200);
    });

    it('answers the same for an unknown email and a wrong password', async () => {
      const email = uniqueEmail();
      addUser({ email });

      const unknown = await login(uniqueEmail(), 'Secret123');
      const wrong = await login(email, 'Wrong123');

      expect(unknown.status).toBe(401);
      expect(wrong.status).toBe(401);
      expect(unknown.body).toEqual({ error: 'Credenciales inválidas' });
      expect(wrong.body).toEqual(unknown.body);
    });

    it('only reveals that a user is blocked after a correct password', async () => {
      const email = uniqueEmail();
      const user = addUser({ email, isBlocked: true });

      const wrong = await login(email, 'Wrong123');
      const right = await login(email, 'Secret123');

      expect(wrong.status).toBe(401);
      expect(right.status).toBe(403);
      expect(right.body.message).toMatch(/bloqueado/);
      expect(user.sessions).toHaveLength(0);
    });

    it.each([
      ['missing body', undefined],
      ['missing password', { email: 'a@b.co' }],
      ['empty email', { email: '  ', password: 'x' }],
      ['object as email (NoSQL injection)', { email: { $ne: null }, password: 'x' }],
      ['object as password', { email: 'a@b.co', password: { $gt: '' } }],
    ])('returns 400 for %s without querying the database', async (_case, body) => {
      const res = await request(app).post('/auth/login').send(body as object);

      expect(res.status).toBe(400);
      expect(UserModel.findOne).not.toHaveBeenCalled();
    });

    it('keeps at most 5 sessions, dropping the oldest and the expired ones', async () => {
      const email = uniqueEmail();
      const user = addUser({ email });
      user.sessions = [
        { tokenHash: 'expired', expiresAt: new Date(Date.now() - 1000) },
        ...Array.from({ length: MAX_SESSIONS }, (_, i) => ({ tokenHash: `old-${i}`, expiresAt: new Date(Date.now() + 100000) })),
      ];

      const res = await login(email, 'Secret123');

      expect(user.sessions).toHaveLength(MAX_SESSIONS);
      expect(user.sessions.map((s) => s.tokenHash)).not.toContain('expired');
      expect(user.sessions.map((s) => s.tokenHash)).not.toContain('old-0');
      expect(user.sessions.at(-1)!.tokenHash).toBe(hashToken(res.body.refreshToken));
    });

    it('blocks the email for 15 minutes after 5 failed attempts', async () => {
      const email = uniqueEmail();
      addUser({ email });

      for (let i = 0; i < 5; i++) expect((await login(email, 'Wrong123')).status).toBe(401);
      const blocked = await login(email, 'Secret123');

      expect(blocked.status).toBe(429);
      expect(blocked.body.error).toMatch(/Demasiados intentos/);
    });

    it('does not count successful logins and limits each email separately', async () => {
      const email = uniqueEmail();
      const other = uniqueEmail();
      addUser({ email });
      addUser({ email: other });

      for (let i = 0; i < 6; i++) expect((await login(email, 'Secret123')).status).toBe(200);
      for (let i = 0; i < 5; i++) await login(other, 'Wrong123');

      expect((await login(other, 'Secret123')).status).toBe(429);
      expect((await login(email, 'Secret123')).status).toBe(200);
    });

    it('counts the email case-insensitively for the limit', async () => {
      const email = uniqueEmail();
      addUser({ email });

      for (let i = 0; i < 5; i++) await login(i % 2 ? email.toUpperCase() : ` ${email}`, 'Wrong123');

      expect((await login(email, 'Secret123')).status).toBe(429);
    });
  });

  describe('POST /auth/refresh-token', () => {
    const loggedIn = async () => {
      const email = uniqueEmail();
      const user = addUser({ email, idUsuario: 'andres', mustChangePassword: false });
      const res = await login(email, 'Secret123');
      return { user, refreshToken: res.body.refreshToken as string };
    };

    it('rotates the refresh token and returns an access token with the same claims as login', async () => {
      const { user, refreshToken } = await loggedIn();

      const res = await refresh(refreshToken);

      expect(res.status).toBe(200);
      expect(res.body.refreshToken).toMatch(/^[a-f0-9]{80}$/);
      expect(res.body.refreshToken).not.toBe(refreshToken);
      expect(decode(res.body.token)).toMatchObject({ id: user._id, idUsuario: 'andres', mustChangePassword: false });
      expect(user.sessions).toHaveLength(1);
      expect(user.sessions[0]).toMatchObject({ tokenHash: hashToken(res.body.refreshToken), previousHash: hashToken(refreshToken) });
    });

    it('lets the new refresh token be used next', async () => {
      const { refreshToken } = await loggedIn();
      const first = await refresh(refreshToken);

      const second = await refresh(first.body.refreshToken);

      expect(second.status).toBe(200);
      expect(second.body.refreshToken).not.toBe(first.body.refreshToken);
    });

    it('gives only an access token to a parallel request with the old token within the grace window', async () => {
      const { user, refreshToken } = await loggedIn();
      const first = await refresh(refreshToken);

      const parallel = await refresh(refreshToken);

      expect(parallel.status).toBe(200);
      expect(parallel.body.token).toBeTruthy();
      expect(parallel.body).not.toHaveProperty('refreshToken');
      expect(user.sessions).toHaveLength(1);
      expect(user.sessions[0].tokenHash).toBe(hashToken(first.body.refreshToken));
    });

    it('treats a reused old token after the grace window as theft and closes that session', async () => {
      const { user, refreshToken } = await loggedIn();
      const first = await refresh(refreshToken);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + ROTATION_GRACE_MS + 1000);

      const reused = await refresh(refreshToken);

      expect(reused.status).toBe(401);
      expect(user.sessions).toHaveLength(0);
      expect((await refresh(first.body.refreshToken)).status).toBe(401);
    });

    it('rejects and removes an expired session', async () => {
      const { user, refreshToken } = await loggedIn();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + REFRESH_TOKEN_TTL_MS + 1000);

      const res = await refresh(refreshToken);

      expect(res.status).toBe(401);
      expect(user.sessions).toHaveLength(0);
    });

    it('rejects a blocked user and closes the session', async () => {
      const { user, refreshToken } = await loggedIn();
      user.isBlocked = true;

      const res = await refresh(refreshToken);

      expect(res.status).toBe(401);
      expect(user.sessions).toHaveLength(0);
    });

    it('does not accept the legacy plain-text refresh token field', async () => {
      addUser({ email: uniqueEmail(), refreshToken: 'legacy-plain-token' });

      expect((await refresh('legacy-plain-token')).status).toBe(401);
    });

    it.each([
      ['missing', undefined, 400],
      ['empty', '', 400],
      ['object (NoSQL injection)', { $ne: null }, 400],
      ['too long', 'a'.repeat(201), 400],
      ['unknown', 'f'.repeat(80), 401],
    ])('rejects a %s token', async (_case, token, status) => {
      const res = await refresh(token);

      expect(res.status).toBe(status);
      expect(res.body).not.toHaveProperty('token');
    });
  });

  describe('POST /auth/logout', () => {
    it('closes only the session of the given token', async () => {
      const email = uniqueEmail();
      const user = addUser({ email });
      const a = (await login(email, 'Secret123')).body.refreshToken;
      const b = (await login(email, 'Secret123')).body.refreshToken;

      const res = await request(app).post('/auth/logout').send({ refreshToken: a });

      expect(res.status).toBe(204);
      expect(user.sessions.map((s) => s.tokenHash)).toEqual([hashToken(b)]);
      expect((await refresh(a)).status).toBe(401);
      expect((await refresh(b)).status).toBe(200);
    });

    it.each([undefined, 'unknown-token', { $ne: null }])('answers 204 for %j without revealing anything', async (token) => {
      const res = await request(app).post('/auth/logout').send({ refreshToken: token });

      expect(res.status).toBe(204);
    });
  });
});
