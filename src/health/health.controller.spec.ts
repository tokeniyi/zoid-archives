import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns a healthy service status', () => {
    const controller = new HealthController();
    const result = controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('zoid-archives-api');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
  });
});
