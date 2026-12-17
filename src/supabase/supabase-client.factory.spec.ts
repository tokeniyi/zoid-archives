import { SupabaseClientFactory } from './supabase-client.factory';
import { SupabaseConnectionConfig } from './supabase.config';

describe('SupabaseClientFactory', () => {
  const factory = new SupabaseClientFactory();
  let fetchSpy: jest.SpiedFunction<typeof fetch> | undefined;

  const response = () =>
    new Response('[]', {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Range': '*/0',
      },
    });

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(response());
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
    fetchSpy = undefined;
  });

  const connection = (
    target: 'local' | 'cloud',
    url: string,
    anonKey: string,
    serviceRoleKey: string,
  ): SupabaseConnectionConfig => ({
    target,
    url,
    anonKey,
    serviceRoleKey,
  });

  async function inspectRequest() {
    if (!fetchSpy) throw new Error('The fetch spy was not initialized.');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [input, init] = fetchSpy.mock.calls[0];
    return {
      url: new URL(String(input)),
      headers: new Headers(init?.headers),
    };
  }

  it.each([
    [
      'local',
      connection(
        'local',
        'http://127.0.0.1:54321',
        'local-anon-key',
        'local-service-role-key',
      ),
    ],
    [
      'cloud',
      connection(
        'cloud',
        'https://project-ref.supabase.co',
        'cloud-anon-key',
        'cloud-service-role-key',
      ),
    ],
  ] as const)(
    'sends public database requests to the selected %s project using its anon key',
    async (_target, selectedConnection) => {
      const client = factory.createPublicClient(selectedConnection);
      await client.from('profiles').select('id');

      const request = await inspectRequest();
      expect(request.url.origin).toBe(selectedConnection.url);
      expect(request.url.pathname).toBe('/rest/v1/profiles');
      expect(request.headers.get('apikey')).toBe(selectedConnection.anonKey);
      expect(request.headers.get('authorization')).toBe(
        `Bearer ${selectedConnection.anonKey}`,
      );
      expect(request.headers.get('authorization')).not.toBe(
        `Bearer ${selectedConnection.serviceRoleKey}`,
      );
    },
  );

  it('forwards the caller token while retaining the anon API key', async () => {
    const selectedConnection = connection(
      'local',
      'http://127.0.0.1:54321',
      'local-anon-key',
      'local-service-role-key',
    );
    const client = factory.createUserClient(
      selectedConnection,
      'verified-member-access-token',
    );

    await client.from('profiles').select('id');

    const request = await inspectRequest();
    expect(request.headers.get('apikey')).toBe(selectedConnection.anonKey);
    expect(request.headers.get('authorization')).toBe(
      'Bearer verified-member-access-token',
    );
    expect(request.headers.get('authorization')).not.toContain(
      selectedConnection.serviceRoleKey,
    );
  });

  it('uses the service-role key only for the privileged server client', async () => {
    const selectedConnection = connection(
      'cloud',
      'https://project-ref.supabase.co',
      'cloud-anon-key',
      'cloud-service-role-key',
    );
    const client = factory.createAdminClient(selectedConnection);

    await client.from('admin_audit_logs').select('id');

    const request = await inspectRequest();
    expect(request.url.origin).toBe(selectedConnection.url);
    expect(request.headers.get('apikey')).toBe(
      selectedConnection.serviceRoleKey,
    );
    expect(request.headers.get('authorization')).toBe(
      `Bearer ${selectedConnection.serviceRoleKey}`,
    );
  });

  it('rejects a missing caller access token', () => {
    const selectedConnection = connection(
      'local',
      'http://127.0.0.1:54321',
      'local-anon-key',
      'local-service-role-key',
    );

    expect(() => factory.createUserClient(selectedConnection, '')).toThrow(
      'A Supabase access token is required.',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
