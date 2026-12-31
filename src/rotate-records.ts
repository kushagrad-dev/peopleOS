// Offline, scoped operator command. First key writes, older keys remain readable.
import { PrismaService } from './prisma/prisma.services';
import { lockWorkspace } from './prisma/workspace';
import { protect, reveal } from './modules/employees/record-privacy';

async function rotate(tenantId:string) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(tenantId)) throw new Error('Workspace ID required');
  const db=new PrismaService();
  try {
    await db.onModuleInit();
    let cursor:string|undefined;
    let changed=0;
    for (;;) {
      const last:string|undefined=cursor;
      const batch=await db.inTenant(tenantId,async tx=>{
        await lockWorkspace(tx,tenantId);
        const rows=await tx.employeeRecord.findMany({where:{tenantId,id:{gt:last},redactedAt:null},orderBy:{id:'asc'},take:5});
        for(const row of rows) {
          const {notes,file}=reveal(row);
          const data=protect(row,notes,file);
          if(row.keyId===data.keyId)continue;
          if(process.argv.includes('--apply')) await tx.employeeRecord.update({where:{id:row.id,tenantId},data});
          changed++;
        }
        return rows.at(-1)?.id;
      });
      if(!batch)break;
      cursor=batch;
    }
    console.log({records:changed,applied:process.argv.includes('--apply')});
  } finally {await db.$disconnect();}
}
rotate(process.argv[2]??'').catch(()=>{console.error('Check scope, key ring, database and grants. Keep all prior keys.');process.exitCode=1;});
