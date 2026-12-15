import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns a liveness status without claiming dependency readiness', () => {
    const controller = new HealthController();
    const result = controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.check).toBe('liveness');
    expect(result.service).toBe('zoid-archives-api');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
  });
});
