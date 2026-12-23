import { Request, Response } from 'express';
import { User } from '../models/module.user';
import { addSession, hashToken, ROTATION_GRACE_MS, signAccessToken, type Session } from '../services/session.service';

const INVALID_REFRESH = 'Refresh token inválido';

const readRefreshToken = (req: Request) => {
  const token = req.body?.refreshToken;
  return typeof token === 'string' && token.length > 0 && token.length <= 200 ? token : null;
};

/**
 * Renueva el access token y rota el refresh token: el anterior deja de servir.
 * Si llega un token ya rotado dentro de la ventana de gracia (peticiones en
 * paralelo) se entrega solo un access token; fuera de ella se trata como
 * reutilización y se cierra esa sesión.
 */
export const refreshToken = async (req: Request, res: Response): Promise<void> => {
  const token = readRefreshToken(req);
  if (!token) {
    res.status(400).json({ error: 'Refresh token requerido' });
    return;
  }

  const hash = hashToken(token);
  const now = Date.now();

  const user = await User.findOne({ 'sessions.tokenHash': hash }).select('+sessions');
  if (user) {
    const sessions = user.sessions as unknown as Session[];
    const current = sessions.find((s) => s.tokenHash === hash)!;
    const others = sessions.filter((s) => s.tokenHash !== hash);

    if (user.isBlocked || current.expiresAt.getTime() <= now) {
      await User.updateOne({ _id: user._id }, { $set: { sessions: others } });
      res.status(401).json({ error: INVALID_REFRESH });
      return;
    }

    const rotated = addSession(others, hash);
    await User.updateOne({ _id: user._id }, { $set: { sessions: rotated.sessions } });
    res.json({ token: signAccessToken(user), refreshToken: rotated.refreshToken });
    return;
  }

  const rotatedFrom = await User.findOne({ 'sessions.previousHash': hash }).select('+sessions');
  if (rotatedFrom) {
    const sessions = rotatedFrom.sessions as unknown as Session[];
    const successor = sessions.find((s) => s.previousHash === hash)!;
    const withinGrace = successor.rotatedAt && now - successor.rotatedAt.getTime() <= ROTATION_GRACE_MS;

    if (withinGrace && !rotatedFrom.isBlocked && successor.expiresAt.getTime() > now) {
      res.json({ token: signAccessToken(rotatedFrom) });
      return;
    }

    // Token viejo reutilizado: posible robo, se cierra esa sesión.
    await User.updateOne(
      { _id: rotatedFrom._id },
      { $set: { sessions: sessions.filter((s) => s !== successor) } },
    );
  }

  res.status(401).json({ error: INVALID_REFRESH });
};

/** Cierra la sesión del refresh token recibido. Responde igual exista o no. */
export const logout = async (req: Request, res: Response): Promise<void> => {
  const token = readRefreshToken(req);
  if (token) {
    await User.updateOne({ 'sessions.tokenHash': hashToken(token) }, { $pull: { sessions: { tokenHash: hashToken(token) } } });
  }
  res.status(204).end();
};
