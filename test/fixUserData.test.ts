import { describe, it, expect, vi, beforeEach } from 'vitest';
import { addUser, resetUsers, users, UserModel } from './fakeUserModel';

vi.mock('../src/models/module.user', () => ({ User: UserModel }));

const { fixUserData, normalizePermissions } = await import('../src/scripts/fixUserData');

describe('fixUserData', () => {
  beforeEach(() => {
    resetUsers();
  });

  it('does nothing when every user is valid', async () => {
    addUser({ permissions: ['read'] });

    expect(await fixUserData({ apply: true })).toEqual([]);
    expect(UserModel.updateOne).not.toHaveBeenCalled();
  });

  it('only reports the changes without --apply', async () => {
    const user = addUser({ permissions: '[ {} ]', idUsuario: undefined });

    const changes = await fixUserData({ apply: false, idUsuario: 'admin' });

    expect(changes).toEqual([{ id: user._id, set: { permissions: [], idUsuario: 'admin' } }]);
    expect(UserModel.updateOne).not.toHaveBeenCalled();
    expect(user.permissions).toBe('[ {} ]');
  });

  it('writes only permissions and idUsuario with --apply', async () => {
    const user = addUser({ permissions: '[ {} ]', idUsuario: undefined, name: 'Andrés' });

    await fixUserData({ apply: true, idUsuario: '  admin ' });

    expect(UserModel.updateOne).toHaveBeenCalledWith({ _id: user._id }, { $set: { permissions: [], idUsuario: 'admin' } });
    expect(user).toMatchObject({ permissions: [], idUsuario: 'admin', name: 'Andrés' });
  });

  it('fixes permissions but keeps idUsuario missing when no value is given', async () => {
    const user = addUser({ permissions: '[ {} ]', idUsuario: '' });

    const changes = await fixUserData({ apply: true });

    expect(changes[0]).toMatchObject({ set: { permissions: [] }, skipped: expect.stringContaining('--id-usuario') });
    expect(user).toMatchObject({ permissions: [], idUsuario: '' });
  });

  it('does not reuse an idUsuario that another user already has', async () => {
    addUser({ email: 'other@example.com', idUsuario: 'admin', permissions: [] });
    const user = addUser({ idUsuario: undefined, permissions: [] });

    const changes = await fixUserData({ apply: true, idUsuario: 'admin' });

    expect(changes[0].skipped).toContain('ya lo usa otro usuario');
    expect(UserModel.updateOne).not.toHaveBeenCalled();
    expect(user.idUsuario).toBeUndefined();
  });

  it('does not give the same idUsuario to several users', async () => {
    addUser({ email: 'a@example.com', idUsuario: undefined, permissions: [] });
    addUser({ email: 'b@example.com', idUsuario: undefined, permissions: [] });

    const changes = await fixUserData({ apply: true, idUsuario: 'admin' });

    expect(changes).toHaveLength(2);
    expect(changes.every((c) => c.skipped?.includes('varios usuarios'))).toBe(true);
    expect(UserModel.updateOne).not.toHaveBeenCalled();
    expect(users.every((u) => u.idUsuario === undefined)).toBe(true);
  });

  it('does not expose the email in the report', async () => {
    addUser({ email: 'private@example.com', permissions: 'x', idUsuario: undefined });

    const changes = await fixUserData({ apply: false, idUsuario: 'admin' });

    expect(JSON.stringify(changes)).not.toContain('private@example.com');
  });
});

describe('normalizePermissions', () => {
  it.each([
    ['[ {} ]', []],
    ['["read","write"]', ['read', 'write']],
    ['no es json', []],
    [[{}, 'read', 3, ' '], ['read']],
    [null, []],
    [undefined, []],
  ])('converts %j to %j', (input, expected) => {
    expect(normalizePermissions(input)).toEqual(expected);
  });
});
