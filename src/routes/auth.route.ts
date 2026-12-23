import { Router } from 'express';
import { login } from '../controllers/auth.controller';
import { logout, refreshToken } from '../controllers/refreshToken.controller';
import { loginRateLimiter } from '../middleware/rateLimit';

export const authRouter = Router();
authRouter.post('/login', loginRateLimiter, login);
authRouter.post('/refresh-token', refreshToken);
authRouter.post('/logout', logout);
