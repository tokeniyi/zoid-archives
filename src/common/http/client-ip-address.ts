import { isIP } from 'node:net';

export interface ClientAddressRequest {
  headers?: {
    'x-real-ip'?: string | string[];
  };
  socket?: {
    remoteAddress?: string | null;
  };
}

/**
 * Resolve the address used by IP-based rate limits.
 *
 * Railway's public HTTP edge overwrites X-Real-IP. Trust it only when explicitly
 * enabled and when it contains exactly one valid IP address. Private-network
 * traffic bypasses that edge, so enabling this setting assumes those callers
 * are trusted too.
 */
export function getClientIpAddress(
  request: ClientAddressRequest,
  trustRailwayProxy: boolean,
): string {
  if (trustRailwayProxy) {
    const headerValue = request.headers?.['x-real-ip'];
    if (typeof headerValue === 'string') {
      const candidate = headerValue.trim();
      if (candidate && isIP(candidate) !== 0) {
        return candidate;
      }
    }
  }

  return request.socket?.remoteAddress || 'unknown';
}
