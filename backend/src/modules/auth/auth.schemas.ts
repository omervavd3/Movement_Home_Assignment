import { z } from 'zod';
import { ROLES } from '../../common/auth/roles';

/** Trimmed and lower-cased, so "Dana@X.com " and "dana@x.com" are the same account. */
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const registerSchema = z.object({
  email,
  password: z
    .string()
    .min(8, 'must be at least 8 characters')
    // bcrypt only uses the first 72 bytes; reject longer input instead of silently ignoring the rest.
    .refine((p) => Buffer.byteLength(p, 'utf8') <= 72, 'must be at most 72 bytes'),
  fullName: z.string().trim().min(1).max(100),
  role: z.enum(ROLES),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(200),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
