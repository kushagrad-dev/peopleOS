import type { ExecutionContext } from '@nestjs/common';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';

describe('AuthRateLimitGuard', () => {
  const context = (ip: string) => ({
    getHandler: () => function login() {},
    switchToHttp: () => ({ getRequest: () => ({ ip }) }),
  }) as unknown as ExecutionContext;

  it('shares limits across replicas without storing plain addresses', async () => {
    const secret=process.env.JWT_SECRET;
    process.env.JWT_SECRET='temporary-test-secret';
    const counts=new Map<string,number>();
    const db={
      $queryRaw:async (_sql:unknown,key:string)=>{
        expect(key).toMatch(/^[a-f0-9]{64}$/);
        const attempts=(counts.get(key)??0)+1;
        counts.set(key,attempts);
        return [{attempts}];
      },
      requestWindow:{deleteMany:jest.fn()},
    } as unknown as import('../../../prisma/prisma.services').PrismaService;
    try{
      const a=new AuthRateLimitGuard(db), b=new AuthRateLimitGuard(db);
      for(let i=0;i<20;i++)expect(await a.canActivate(context('127.0.0.1'))).toBe(true);
      await expect(b.canActivate(context('127.0.0.1'))).rejects.toThrow('Too many requests');
      expect(await b.canActivate(context('127.0.0.2'))).toBe(true);
    }finally{if(secret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=secret}
  });
});
