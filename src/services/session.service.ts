import crypto from 'crypto';
import jwt from 'jsonwebtoken';

export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_SESSIONS = 5;
// Dos peticiones en paralelo pueden renovar con el mismo token: la segunda,
// dentro de esta ventana, recibe un access token sin rotar de nuevo.
export const ROTATION_GRACE_MS = 30 * 1000;

export interface Session {
  tokenHash: string;
  expiresAt: Date;
  previousHash?: string | null;
  rotatedAt?: Date | null;
}

interface TokenUser {
  _id: unknown;
  role?: string | null;
  email?: string | null;
  name?: string | null;
  createdAt?: Date | null;
  avatar?: string | null;
  permissions?: string[];
  idUsuario?: string | null;
  mustChangePassword?: boolean | null;
}

/** En la base de datos solo se guarda el hash del refresh token. */
export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export const signAccessToken = (user: TokenUser) =>
  jwt.sign(
    {
      id: user._id,
      role: user.role,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      avatar: user.avatar,
      permissions: user.permissions,
      idUsuario: user.idUsuario,
      mustChangePassword: user.mustChangePassword,
    },
    process.env.JWT_SECRET!,
    { expiresIn: '1h' }
  );

/**
 * Devuelve las sesiones vigentes más una nueva (máximo MAX_SESSIONS; se
 * descartan las más antiguas) y el refresh token en claro, que solo ve el cliente.
 */
export function addSession(sessions: Session[], previousHash: string | null = null) {
  const refreshToken = crypto.randomBytes(40).toString('hex');
  const now = Date.now();
  const session: Session = {
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(now + REFRESH_TOKEN_TTL_MS),
    previousHash,
    rotatedAt: previousHash ? new Date(now) : null,
  };
  const active = sessions.filter((s) => s.expiresAt.getTime() > now);

  return { refreshToken, sessions: [...active, session].slice(-MAX_SESSIONS) };
}
