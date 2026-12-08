import { AuthService } from './auth.service';

describe('AuthService.register', () => {
  it('normalizes email, hashes the password, and returns no password hash', async () => {
    const captured: { data?: Record<string, unknown> } = {};
    const prisma = {
      user: {
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          captured.data = data;
          return Promise.resolve({
            id: 'user-1',
            displayName: data.displayName,
            email: data.email,
            passwordHash: data.passwordHash,
          });
        }),
      },
    };
    const service = new AuthService(
      prisma as never,
      { signAsync: jest.fn() } as never,
      { getOrThrow: jest.fn() } as never,
    );

    const profile = await service.register({
      displayName: '  Alice  ',
      email: ' Alice@Example.COM ',
      password: 'long-enough-password',
      passwordConfirmation: 'long-enough-password',
    });

    expect(captured.data?.displayName).toBe('Alice');
    expect(captured.data?.email).toBe('alice@example.com');
    expect(typeof captured.data?.passwordHash).toBe('string');
    expect(
      (captured.data?.passwordHash as string).startsWith('$argon2id$'),
    ).toBe(true);
    expect(profile).toEqual({
      id: 'user-1',
      displayName: 'Alice',
      email: 'alice@example.com',
    });
  });
});
