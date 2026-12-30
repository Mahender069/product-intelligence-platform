import { z } from 'zod';

export const registerSchema = z.object({
  email: z
    .string()
    .email()
    .transform((email) => email.toLowerCase()),
  password: z.string().min(12),
});

export const loginSchema = registerSchema;
export const workspaceSchema = z.object({
  name: z.string().trim().min(1).max(120),
});
export const roleSchema = z.enum(['admin', 'pm', 'viewer']);
export type Role = z.infer<typeof roleSchema>;
export type SessionClaims = { userId: string };
