// Request schemas of the auth module, mirroring components.schemas in the
// contract (RegisterRequest, LoginRequest, RefreshTokenRequest,
// UpdateProfileRequest). Strict objects: unknown fields are a 400, which is
// what keeps `role` or `email` out of PATCH /users/me.
import { z } from 'zod';

export const registerBody = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(8).max(72),
  fullName: z.string().min(2).max(100),
});

export const loginBody = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(72),
  deviceId: z.string().min(1).max(100).optional(),
});

export const refreshTokenBody = z.strictObject({
  refreshToken: z.string().min(32).max(256),
});

export const updateProfileBody = z.strictObject({
  fullName: z.string().min(2).max(100),
});
