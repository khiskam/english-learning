import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns a minimal healthy response without internal configuration', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();

    expect(moduleRef.get(HealthController).getHealth()).toEqual({
      status: 'ok',
    });
    await moduleRef.close();
  });
});
