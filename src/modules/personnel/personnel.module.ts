import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma, Role } from '@prisma/client';
import { IsString, Matches } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.services';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser, type AuthenticatedUser as Actor } from '../auth/decorators/current-user.decorator';
import { recordAudit } from '../audit/audit-event';
import { workDay } from '../attendance/time';

function hr(a: Actor) {
  return a.role === Role.OWNER || a.role === Role.ADMIN || a.role === Role.HR_MANAGER;
}
function date(s: string) {
  const d = new Date(s);
  if (!Number.isFinite(+d) || d.toISOString().slice(0,10) !== s)
    throw new BadRequestException('Check the date.');
  return d;
}
class Dates {
  @Matches(/^(?:\d\d-\d\d)?$/) birthday!: string;
  @IsString() probation!: string;
}
@Controller('personnel')
@UseGuards(JwtAuthGuard)
export class PersonnelController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async overview(@CurrentUser() a: Actor) {
    const tenantId = a.tenantId;
    return this.db.inTenant(tenantId, async tx => {
      const people = await tx.employee.findMany({
        where: { tenantId, ...(hr(a) ? {} : { userId: a.userId, archivedAt: null }) },
        select: { id:true, fullName:true, employeeCode:true, jobTitle:true, joiningDate:true, userId:true, archivedAt:true, status:true },
        orderBy: { fullName:'asc' },
      });
      const company = await tx.tenant.findUniqueOrThrow({ where:{ id:tenantId }, select:{ name:true } });
      const where = { tenantId, employeeId:{ in:people.map(p=>p.id) } };
      const dates = await tx.personnelDate.findMany({ where });
      const files = await tx.staffFile.findMany({ where, select:{ id:true, employeeId:true, name:true, created:true }, orderBy:{created:'desc'} });
      const assets = await tx.equipment.findMany({ where, orderBy:{issued:'desc'} });
      const exits = await tx.departure.findMany({ where, orderBy:{created:'desc'} });
      return { company:company.name, today:workDay(new Date()), people:people.map(({userId,...p})=>({
        ...p, self:userId===a.userId, dates:dates.find(d=>d.employeeId===p.id),
        files:files.filter(d=>d.employeeId===p.id), assets:assets.filter(d=>d.employeeId===p.id),
        exits:exits.filter(d=>d.employeeId===p.id),
      })) };
    });
  }

  private async change<T>(a:Actor, employeeId:string, field:string,
    action:(tx:Prisma.TransactionClient, scope:{tenantId:string;employeeId:string})=>Promise<T>, self=false) {
    if (!self && !hr(a)) throw new ForbiddenException();
    const tenantId = a.tenantId;
    try {
      return await this.db.inTenant(tenantId, async tx=>{
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'personnel:'+employeeId}, 0))`;
        const employee = await tx.employee.findFirst({where:{tenantId,id:employeeId},select:{userId:true,status:true,archivedAt:true}});
        if (!employee || (self && employee.userId!==a.userId)) throw new NotFoundException();
        if ((employee.archivedAt || employee.status==='EXITED') && ['assign','resignation'].includes(field))
          throw new ConflictException('Employee is inactive.');
        if (field==='decision' && employee.userId===a.userId) throw new ForbiddenException('Another HR reviewer must decide.');
        const result = await action(tx,{tenantId,employeeId});
        await recordAudit(tx,a,'UPDATED','EMPLOYEE',employeeId,[field]);
        return result;
      });
    } catch(e) {
      if(e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2002')
        throw new ConflictException('An active record already exists.');
      throw e;
    }
  }

  @Post(':id/dates')
  dates(@CurrentUser() a:Actor,@Param('id',ParseUUIDPipe) id:string,@Body() b:Dates) {
    if (b.birthday) date('2000-'+b.birthday);
    const data = { birthday:b.birthday || null, probation:b.probation ? date(b.probation) : null };
    return this.change(a,id,'reminders',(tx,scope)=>tx.personnelDate.upsert({
      where:{tenantId_employeeId:scope}, create:{...scope,...data}, update:data,
    }));
  }

  @Post(':id/files')
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:2097152,files:1,fields:0}}))
  upload(@CurrentUser() a:Actor,@Param('id',ParseUUIDPipe) id:string,
    @UploadedFile() file?:{buffer:Buffer;originalname:string}) {
    if (!file || file.buffer.subarray(0,5).toString()!=='%PDF-' || !file.buffer.subarray(-1024).includes('%%EOF'))
      throw new BadRequestException('Choose a PDF up to 2 MiB.');
    const name = file.originalname.replace(/[^a-zA-Z0-9._ -]/g,'_').replace(/\.pdf$/i,'').slice(0,110)+'.pdf';
    return this.change(a,id,'document uploaded',(tx,scope)=>tx.staffFile.create({
      data:{...scope,name,content:new Uint8Array(file.buffer)},select:{id:true,name:true},
    }));
  }

  @Get(':id/files/:file')
  async download(@CurrentUser() a:Actor,@Param('id',ParseUUIDPipe) employeeId:string,@Param('file',ParseUUIDPipe) id:string) {
    const tenantId=a.tenantId;
    return this.db.inTenant(tenantId,async tx=>{
      if (!hr(a) && !await tx.employee.findFirst({where:{tenantId,id:employeeId,userId:a.userId,archivedAt:null}}))
        throw new NotFoundException();
      const doc=await tx.staffFile.findFirst({where:{tenantId,employeeId,id}});
      if (!doc) throw new NotFoundException();
      return new StreamableFile(Buffer.from(doc.content),{type:'application/octet-stream',disposition:'attachment; filename="'+doc.name+'"'});
    });
  }

  @Delete(':id/files/:file')
  remove(@CurrentUser() a:Actor,@Param('id',ParseUUIDPipe) employeeId:string,@Param('file',ParseUUIDPipe) id:string) {
    return this.change(a,employeeId,'document removed',(tx,scope)=>tx.staffFile.deleteMany({where:{...scope,id}}));
  }
}

@Module({imports:[PrismaModule,AuthModule],controllers:[PersonnelController]})
export class PersonnelModule {}
