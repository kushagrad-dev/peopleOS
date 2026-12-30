// This isolated controller test does not bootstrap Nest's ESM configuration module.
jest.mock('../auth/auth.module',()=>({AuthModule:class TestAuthModule {}}));
import { LaunchController } from './launch.module';
import { Role } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.services';

describe('Hosted checkout, offline provider contract',()=>{
  const env=process.env;
  afterEach(()=>{process.env=env;jest.restoreAllMocks()});
  it('requires matching workspace, price and test environment before granting seats',async()=>{
    process.env={...env,STRIPE_TEST_KEY:'sk_test_fixture',STRIPE_GROWTH_PRICE:'price_fixture',APP_ORIGIN:'https://example.test'};
    const updateMany=jest.fn().mockResolvedValue({count:1});
    const tx={workspaceOption:{findUnique:async()=>({checkout:'cs_test'}),updateMany}};
    const controller=new LaunchController({inTenant:(_:string,cb:(t:typeof tx)=>unknown)=>cb(tx)} as unknown as PrismaService);
    const actor={tenantId:'ours',userId:'owner',role:Role.OWNER,email:'owner@example.test'};
    const session={id:'cs_test',status:'complete',client_reference_id:'ours',payment_status:'paid',livemode:false,
      subscription:{status:'active',items:{data:[{price:{id:'price_fixture'},current_period_end:2000000000}]}}};
    const remote=jest.spyOn(global,'fetch');
    for(const change of [{livemode:true},{client_reference_id:'theirs'},{subscription:null}]){
      remote.mockResolvedValueOnce(Response.json({...session,...change}));
      await expect(controller.sync(actor)).rejects.toThrow();
    }
    expect(updateMany).not.toHaveBeenCalled();
    remote.mockResolvedValueOnce(Response.json(session));
    await controller.sync(actor);
    expect(updateMany).toHaveBeenCalledWith({where:{tenantId:'ours',checkout:'cs_test'},data:{paidThrough:new Date(2000000000000)}});
  });
});
