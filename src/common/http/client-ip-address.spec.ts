import { getClientIpAddress } from './client-ip-address';

describe('getClientIpAddress', () => {
  const socket = { remoteAddress: '10.0.0.8' };

  it('uses a valid X-Real-IP address when Railway proxy trust is enabled', () => {
    expect(
      getClientIpAddress(
        { headers: { 'x-real-ip': '203.0.113.12' }, socket },
        true,
      ),
    ).toBe('203.0.113.12');
  });

  it('accepts valid IPv6 X-Real-IP values', () => {
    expect(
      getClientIpAddress(
        { headers: { 'x-real-ip': '2001:db8::12' }, socket },
        true,
      ),
    ).toBe('2001:db8::12');
  });

  it('ignores X-Real-IP when Railway proxy trust is disabled', () => {
    expect(
      getClientIpAddress(
        { headers: { 'x-real-ip': '203.0.113.12' }, socket },
        false,
      ),
    ).toBe(socket.remoteAddress);
  });

  it.each([
    'not-an-ip',
    '203.0.113.12, 198.51.100.7',
    '',
  ])('falls back to the socket address for malformed X-Real-IP: %s', (header) => {
    expect(
      getClientIpAddress(
        { headers: { 'x-real-ip': header }, socket },
        true,
      ),
    ).toBe(socket.remoteAddress);
  });

  it('falls back to the socket address when X-Real-IP is missing or repeated', () => {
    expect(getClientIpAddress({ socket }, true)).toBe(socket.remoteAddress);
    expect(
      getClientIpAddress(
        { headers: { 'x-real-ip': ['203.0.113.12', '198.51.100.7'] }, socket },
        true,
      ),
    ).toBe(socket.remoteAddress);
  });

  it('returns unknown when no socket address is available', () => {
    expect(getClientIpAddress({}, true)).toBe('unknown');
  });
});
