import bcrypt from 'bcrypt';
import { vi } from 'vitest';

// Modelo User en memoria: implementa solo lo que usan los controladores de auth y usuario.
export interface FakeUser {
  _id: string;
  email: string;
  password: string;
  role: string;
  name: string;
  idUsuario: string;
  isBlocked: boolean;
  mustChangePassword: boolean;
  sessions: { tokenHash: string; expiresAt: Date; previousHash?: string | null; rotatedAt?: Date | null }[];
  [key: string]: unknown;
  set(key: string, value: unknown): void;
  save: ReturnType<typeof vi.fn>;
}

export const users: FakeUser[] = [];

export function addUser(overrides: Partial<FakeUser> & { plainPassword?: string } = {}): FakeUser {
  const { plainPassword = 'Secret123', ...rest } = overrides;
  const user = {
    _id: `id-${users.length + 1}`,
    email: 'admin@example.com',
    password: bcrypt.hashSync(plainPassword, 4),
    role: 'superAdmin',
    name: 'Admin',
    idUsuario: 'admin',
    isBlocked: false,
    mustChangePassword: false,
    sessions: [],
    set(key: string, value: unknown) {
      (this as Record<string, unknown>)[key] = value;
    },
    save: vi.fn(async () => undefined),
    ...rest,
  } as FakeUser;
  users.push(user);
  return user;
}

const matches = (user: FakeUser, filter: Record<string, unknown>) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === 'sessions.tokenHash') return user.sessions.some((s) => s.tokenHash === value);
    if (key === 'sessions.previousHash') return user.sessions.some((s) => s.previousHash === value);
    return user[key] === value;
  });

/** Imita una query de Mongoose: encadena .select() y se puede esperar con await. */
const query = <T>(result: T) => ({
  select: () => query(result),
  lean: () => query(result),
  then: (resolve: (value: T) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
});

export const UserModel = {
  find: vi.fn(() => query([...users])),
  exists: vi.fn(async (filter: Record<string, unknown>) => {
    const user = users.find((u) => matches(u, filter));
    return user ? { _id: user._id } : null;
  }),
  findOne: vi.fn((filter: Record<string, unknown>) => query(users.find((u) => matches(u, filter)) ?? null)),
  findById: vi.fn((id: string) => query(users.find((u) => u._id === id) ?? null)),
  findByIdAndUpdate: vi.fn(async (id: string, update: Record<string, unknown>) => {
    const user = users.find((u) => u._id === id);
    if (user) Object.assign(user, update);
    return user ?? null;
  }),
  updateOne: vi.fn(async (
    filter: Record<string, unknown>,
    update: { $set?: Partial<FakeUser>; $pull?: { sessions?: { tokenHash: string } } },
  ) => {
    const user = users.find((u) => matches(u, filter));
    const pull = update.$pull?.sessions?.tokenHash;
    if (user && update.$set) Object.assign(user, update.$set);
    if (user && pull) user.sessions = user.sessions.filter((s) => s.tokenHash !== pull);
    return { matchedCount: user ? 1 : 0 };
  }),
};

export const resetUsers = () => {
  users.length = 0;
  Object.values(UserModel).forEach((fn) => fn.mockClear());
};
