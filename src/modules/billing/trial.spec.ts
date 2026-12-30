import { Prisma } from '@prisma/client';
import { usage } from './entitlements';

describe('Growth trial entitlement',()=>{
  it.each([[-60000,50],[60000,250]])('expires against server time (%i ms)',async(offset,limit)=>{
    const tx={
      subscription:{findUnique:async()=>null}, employee:{count:async()=>12},
      workspaceOption:{findUnique:async()=>({trialEnd:new Date(Date.now()+offset)})},
    } as unknown as Prisma.TransactionClient;
    expect((await usage(tx,'test')).seatLimit).toBe(limit);
  });
});
