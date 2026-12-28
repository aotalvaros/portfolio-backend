import { User } from '../models/module.user';

/**
 * Corrige usuarios con datos que no cumplen el esquema actual:
 * - `permissions` que no es una lista de textos (por ejemplo el texto "[ {} ]").
 * - `idUsuario` ausente o vacío.
 *
 * Solo escribe esos dos campos con updateOne; el resto del documento no se toca.
 * Sin `apply` solo informa lo que cambiaría.
 */

interface RawUser {
  _id: unknown;
  idUsuario?: unknown;
  permissions?: unknown;
}

export interface FixOptions {
  apply: boolean;
  idUsuario?: string;
}

export interface FixChange {
  id: string;
  set: { permissions?: string[]; idUsuario?: string };
  skipped?: string;
}

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Conserva solo los permisos que sean texto; lo demás se descarta. */
export const normalizePermissions = (value: unknown): string[] => {
  let list = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      list = [];
    }
  }
  return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : [];
};

const hasIdUsuario = (value: unknown) => typeof value === 'string' && value.trim() !== '';

export const fixUserData = async ({ apply, idUsuario }: FixOptions): Promise<FixChange[]> => {
  const newId = idUsuario?.trim();
  const users = (await User.find({}, { _id: 1, idUsuario: 1, permissions: 1 }).lean()) as RawUser[];
  const withoutId = users.filter((user) => !hasIdUsuario(user.idUsuario));
  const changes: FixChange[] = [];

  for (const user of users) {
    const change: FixChange = { id: String(user._id), set: {} };

    if (!isStringList(user.permissions)) {
      change.set.permissions = normalizePermissions(user.permissions);
    }

    if (!hasIdUsuario(user.idUsuario)) {
      if (!newId) {
        change.skipped = 'Falta idUsuario: pásalo con --id-usuario <valor>.';
      } else if (withoutId.length > 1) {
        change.skipped = 'Hay varios usuarios sin idUsuario: asígnalos a mano.';
      } else if (await User.exists({ idUsuario: newId })) {
        change.skipped = `El idUsuario "${newId}" ya lo usa otro usuario.`;
      } else {
        change.set.idUsuario = newId;
      }
    }

    if (Object.keys(change.set).length === 0 && !change.skipped) continue;

    if (apply && Object.keys(change.set).length > 0) {
      await User.updateOne({ _id: user._id }, { $set: change.set });
    }
    changes.push(change);
  }

  return changes;
};
