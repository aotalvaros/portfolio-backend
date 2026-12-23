import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { comparePassword } from '../utils/hash';
import { User } from '../models/module.user';
import { addSession, signAccessToken, type Session } from '../services/session.service';

// Hash de relleno: si el correo no existe se compara igual, para que el tiempo
// de respuesta no revele qué correos están registrados.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);
const INVALID_CREDENTIALS = 'Credenciales inválidas';

export const login = async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    res.status(400).json({ error: 'Email y contraseña son obligatorios' });
    return;
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+sessions');
  const match = await comparePassword(password, user?.password ?? DUMMY_HASH);

  // Mismo mensaje si el correo no existe o si la contraseña es incorrecta.
  if (!user || !match) {
    res.status(401).json({ error: INVALID_CREDENTIALS });
    return;
  }

  // Solo se informa el bloqueo a quien demostró conocer la contraseña.
  if (user.isBlocked) {
    res.status(403).json({
      status: 'error',
      message: 'Usuario bloqueado. Contacta al administrador.',
    });
    return;
  }

  const { refreshToken, sessions } = addSession(user.sessions as unknown as Session[]);
  // Solo se escribe el campo sessions: datos antiguos del usuario que no
  // cumplan el esquema no deben impedir el inicio de sesión.
  await User.updateOne({ _id: user._id }, { $set: { sessions } });

  res.status(200).json({
    token: signAccessToken(user),
    refreshToken,
    status: 'success',
    message: user.mustChangePassword
      ? 'Inicio de sesión exitoso. Debe cambiar su contraseña al entrar al sistema.'
      : 'Inicio de sesión exitoso',
    mustChangePassword: user.mustChangePassword,
    idUsuario: user.idUsuario,
  });
};
