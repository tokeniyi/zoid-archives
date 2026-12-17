import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth.service';
import { SupabaseAuthGuard } from './supabase-auth.guard';

describe('SupabaseAuthGuard', () => {
  const authService = { verifyAccessToken: jest.fn() };
  const guard = new SupabaseAuthGuard(authService as unknown as AuthService);
  const context = (authorization?: string) => ({
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  }) as unknown as ExecutionContext;

  beforeEach(() => jest.clearAllMocks());

  it('rejects requests without a bearer token', async () => {
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authService.verifyAccessToken).not.toHaveBeenCalled();
  });

  it('verifies and attaches the identity represented by the bearer token', async () => {
    const user = { id: 'user-1', email: 'member@example.com', role: 'member', accessToken: 'token' };
    authService.verifyAccessToken.mockResolvedValue(user);
    const request = { headers: { authorization: 'Bearer token' } };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(authService.verifyAccessToken).toHaveBeenCalledWith('token');
    expect(request).toHaveProperty('user', user);
  });
});
