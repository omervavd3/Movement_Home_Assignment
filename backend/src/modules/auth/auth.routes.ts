import { Router, type RequestHandler } from 'express';
import { currentUser } from '../../common/middleware/auth';
import type { AuthService } from './auth.service';
import { loginSchema, registerSchema } from './auth.schemas';

/**
 * Routes + controllers for /api/auth. Each handler only does HTTP work:
 * validate the request with zod (a ZodError becomes a 400 in the error
 * handler), call the service, send the result. No business logic here.
 *
 * Mounted BEFORE the global authenticate middleware, so register and login
 * are public. /me opts in to authentication explicitly.
 */
export function createAuthRouter(deps: {
  authService: AuthService;
  authenticate: RequestHandler;
  loginRateLimit: RequestHandler;
}): Router {
  const { authService, authenticate, loginRateLimit } = deps;
  const router = Router();

  router.post('/register', async (req, res) => {
    const input = registerSchema.parse(req.body);
    const user = await authService.register(input);
    req.log.info({ userId: user.id, role: user.role }, 'User registered');
    res.status(201).json(user);
  });

  router.post('/login', loginRateLimit, async (req, res) => {
    const input = loginSchema.parse(req.body);
    try {
      const result = await authService.login(input);
      req.log.info({ userId: result.user.id }, 'User logged in');
      res.json(result);
    } catch (err) {
      req.log.warn('Login failed');
      throw err;
    }
  });

  router.get('/me', authenticate, async (req, res) => {
    res.json(await authService.getProfile(currentUser(req).id));
  });

  return router;
}
