import rateLimit from 'express-rate-limit';

export const contactRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 3,
  message: {
    error: 'Demasiadas solicitudes. Inténtalo de nuevo en un momento.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Límite de intentos fallidos de login por correo. Va por correo y no por IP
 * porque las peticiones llegan desde el servidor de Next (misma IP para todos).
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = req.body?.email;
    return `login:${typeof email === 'string' ? email.trim().toLowerCase() : ''}`;
  },
  message: { error: 'Demasiados intentos de inicio de sesión. Inténtalo de nuevo en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
});
