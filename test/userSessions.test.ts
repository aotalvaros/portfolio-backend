import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { addUser, resetUsers, UserModel } from './fakeUserModel';

vi.mock('../src/models/module.user', () => ({ User: UserModel }));

const { app } = await import('../src/app');

const bearer = (user: { _id: string; role: string; email: string }) =>
  `Bearer ${jwt.sign({ id: user._id, role: user.role, email: user.email }, process.env.JWT_SECRET!, { expiresIn: '1h' })}`;

const session = () => ({ tokenHash: 'hash', expiresAt: new Date(Date.now() + 100000) });

describe('sessions closed by user changes', () => {
  beforeEach(() => {
    resetUsers();
  });

  it('closes every session when the password changes', async () => {
    const user = addUser({ email: 'a@example.com', mustChangePassword: true, sessions: [session(), session()] });

    const res = await request(app).patch('/user/password').set('Authorization', bearer(user)).send({ newPassword: 'NewSecret123' });

    expect(res.status).toBe(200);
    expect(UserModel.findByIdAndUpdate).toHaveBeenCalledWith(user._id, expect.objectContaining({ sessions: [] }));
    expect(user.sessions).toEqual([]);
  });

  it('closes every session of a user when it is blocked, but not when unblocked', async () => {
    const admin = addUser({ email: 'admin@example.com', role: 'superAdmin' });
    const target = addUser({ email: 'user@example.com', role: 'user', sessions: [session()] });

    const blocked = await request(app).patch(`/user/${target._id}/block`).set('Authorization', bearer(admin)).send({ isBlocked: true });
    expect(blocked.status).toBe(200);
    expect(target.sessions).toEqual([]);

    target.sessions = [session()];
    await request(app).patch(`/user/${target._id}/block`).set('Authorization', bearer(admin)).send({ isBlocked: false });
    expect(target.sessions).toHaveLength(1);
  });

  it('does not include sessions in the profile response', async () => {
    const user = addUser({ email: 'p@example.com', sessions: [session()] });
    const select = vi.fn(() => ({ lean: async () => ({ _id: user._id, email: user.email }) }));
    UserModel.findById.mockReturnValueOnce({ select } as never);

    await request(app).get('/user/profile').set('Authorization', bearer(user));

    expect(select).toHaveBeenCalledWith(expect.stringContaining('-sessions'));
  });
});
