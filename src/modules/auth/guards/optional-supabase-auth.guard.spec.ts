import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth.service';
import { OptionalSupabaseAuthGuard } from './optional-supabase-auth.guard';

describe('OptionalSupabaseAuthGuard', () => {
  const authService = { verifyAccessToken: jest.fn() };
  const guard = new OptionalSupabaseAuthGuard(authService as unknown as AuthService);
  const context = (authorization?: string) => ({
    switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }),
  }) as unknown as ExecutionContext;

  beforeEach(() => jest.clearAllMocks());

  it('allows anonymous requests without an Authorization header', async () => {
    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(authService.verifyAccessToken).not.toHaveBeenCalled();
  });

  it('attaches the verified user when a valid optional bearer token is supplied', async () => {
    const user = { id: 'member-id', email: 'member@example.test', role: 'member', accessToken: 'valid-token' };
    authService.verifyAccessToken.mockResolvedValue(user);
    const request = { headers: { authorization: 'Bearer valid-token' } };
    const ctx = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request).toHaveProperty('user', user);
  });

  it('rejects malformed Authorization headers', async () => {
    await expect(guard.canActivate(context('Basic invalid'))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects invalid or expired optional bearer tokens', async () => {
    authService.verifyAccessToken.mockRejectedValue(new UnauthorizedException());
    await expect(guard.canActivate(context('Bearer expired-token'))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
