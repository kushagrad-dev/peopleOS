import { Injectable } from '@nestjs/common';
import { mail } from './mail';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn, Length, Matches } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.services';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser, type AuthenticatedUser as Actor } from '../auth/decorators/current-user.decorator';
import { workDay } from '../attendance/time';

class Claim {
  @Length(2,140) description!:string;
  @Matches(/^\d{1,7}(\.\d{1,2})?$/) amount!:string;
  @Matches(/^\d{4}-\d\d-\d\d$/) spent!:string;
}
class Review { @IsIn(['Approved','Rejected']) status!:string; }
function founder(a:Actor) { return a.role==='OWNER'||a.role==='ADMIN'; }

@Controller('desk')
@UseGuards(JwtAuthGuard)
export class DeskController {
  constructor(private db:PrismaService) {}

  @Post('expenses')
  @UseInterceptors(FileInterceptor('receipt',{limits:{fileSize:2097152,files:1,fields:3}}))
  submit(@CurrentUser() a:Actor,@Body() body:Claim,@UploadedFile() file?:{buffer:Buffer}) {
    const amount=Math.round(Number(body.amount)*100), spent=new Date(body.spent);
    if (!amount || body.description.trim().length<2 || !Number.isFinite(+spent) || spent.toISOString().slice(0,10)!==body.spent || spent>workDay(new Date())
      || !file || file.buffer.subarray(0,5).toString()!=='%PDF-' || !file.buffer.subarray(-1024).includes('%%EOF'))
      throw new BadRequestException('Enter a positive amount, valid date and PDF receipt.');
    return this.db.inTenant(a.tenantId,tx=>tx.expense.create({data:{
      tenantId:a.tenantId,userId:a.userId,amount,spent,description:body.description.trim(),receipt:new Uint8Array(file.buffer),
    },select:{id:true}}));
  }

  @Get('expenses/:id')
  async receipt(@CurrentUser() a:Actor,@Param('id',ParseUUIDPipe) id:string) {
    const doc=await this.db.inTenant(a.tenantId,tx=>tx.expense.findFirst({
      where:{id,tenantId:a.tenantId,...(founder(a)?{}:{userId:a.userId})},select:{receipt:true},
    }));
    if(!doc) throw new NotFoundException();
    return new StreamableFile(Buffer.from(doc.receipt),{type:'application/octet-stream',disposition:'attachment; filename="receipt.pdf"'});
  }

  @Post('expenses/:id')
  async review(@CurrentUser() a:Actor,@Param('id',ParseUUIDPipe) id:string,@Body() b:Review) {
    if(!founder(a)) throw new ForbiddenException();
    const result=await this.db.inTenant(a.tenantId,tx=>tx.expense.updateMany({
      where:{id,tenantId:a.tenantId,userId:{not:a.userId},status:'Pending'},
      data:{status:b.status,reviewer:a.userId,reviewed:new Date()},
    }));
    if(!result.count) throw new ConflictException('No eligible pending expense.');
    return result;
  }

  @Get()
  desk(@CurrentUser() a:Actor,@Query('month') month:string) {
    if(!/^20\d\d-(0[1-9]|1[012])$/.test(month)) throw new BadRequestException();
    const tenantId=a.tenantId, today=workDay(new Date()), start=new Date(month+'-01'), end=new Date(start);
    end.setUTCMonth(end.getUTCMonth()+1);
    return this.db.inTenant(tenantId,async tx=>{
      const expenses=await tx.expense.findMany({
        where:{tenantId,spent:{gte:start,lt:end},...(founder(a)?{}:{userId:a.userId})},
        select:{id:true,userId:true,description:true,amount:true,spent:true,status:true},orderBy:{spent:'desc'},
      });
      const users=await tx.user.findMany({where:{tenantId,id:{in:expenses.map(e=>e.userId)}},select:{id:true,fullName:true}});
      const claims=expenses.map(({userId,...e})=>({...e,name:users.find(u=>u.id===userId)?.fullName,self:userId===a.userId}));
      if(!founder(a)) return {claims};
      const staff=await tx.employee.findMany({where:{tenantId,archivedAt:null,status:{not:'EXITED'}},select:{id:true,userId:true,status:true}});
      const shifts=await tx.attendanceShift.findMany({where:{tenantId,day:today},select:{userId:true}});
      const leave=await tx.leaveRequest.findMany({where:{tenantId,status:'APPROVED',startDate:{lte:today},endDate:{gte:today}},select:{employeeId:true}});
      const present=staff.filter(p=>shifts.some(s=>s.userId===p.userId));
      const away=staff.filter(p=>!present.includes(p)&&(p.status==="ON_LEAVE"||leave.some(l=>l.employeeId===p.id)));
      const payroll=await tx.payrollRun.findFirst({where:{tenantId,period:month},select:{status:true,items:{select:{netMinor:true}}}});
      const pendingLeave=await tx.leaveRequest.count({where:{tenantId,status:'PENDING'}});
      const pendingExpenses=await tx.expense.count({where:{tenantId,status:'Pending'}});
      const holidays=await tx.holiday.findMany({where:{tenantId,day:{gte:today}},orderBy:{day:'asc'},take:5});
      const corrections=await tx.correction.count({where:{tenantId,status:'Pending'}});
      const exits=await tx.departure.count({where:{tenantId,state:'Pending'}});
      const reviews=await tx.personnelDate.count({where:{tenantId,employeeId:{in:staff.map(p=>p.id)},probation:{lte:new Date(+today+7*86400000)}}});
      return {claims,stats:{corrections,exits,reviews,employees:staff.length,present:present.length,leave:away.length,missing:staff.length-present.length-away.length,
        pendingLeave,pendingExpenses,holidays,payroll:payroll?.items.reduce((sum,i)=>sum+i.netMinor,0),stage:payroll?.status}};
    });
  }
}
@Injectable()
class DailyMail {
  constructor(private db:PrismaService){}
  private timer?:ReturnType<typeof setInterval>;
  private sent=new Set<string>();
  private busy=false;
  private day='';
  onModuleInit(){
    if(!process.env.DIGEST_TENANTS || !process.env.RESEND_API_KEY)return;
    this.timer=setInterval(()=>void this.tick(),15*60000);
    this.timer.unref();
    void this.tick();
  }
  onModuleDestroy(){clearInterval(this.timer);}
  async tick(){
    const now=new Date(Date.now()+19800000);
    if(this.busy||now.getUTCHours()!==9)return;
    if(this.day!==now.toISOString().slice(0,10)){this.sent.clear();this.day=now.toISOString().slice(0,10);}
    this.busy=true;
    try {
      for(const tenantId of (process.env.DIGEST_TENANTS||'').split(',').map(t=>t.trim()).filter(Boolean)){
        const d=await this.db.inTenant(tenantId,async tx=>({
          owners:await tx.user.findMany({where:{tenantId,status:'ACTIVE',role:'OWNER'},select:{email:true,id:true}}),
          expenses:await tx.expense.count({where:{tenantId,status:'Pending'}}),
          leaves:await tx.leaveRequest.count({where:{tenantId,status:'PENDING'}}),
          corrections:await tx.correction.count({where:{tenantId,status:'Pending'}}),
          exits:await tx.departure.count({where:{tenantId,state:'Pending'}}),
        }));
        for(const owner of d.owners){
          const key='daily-'+owner.id+'-'+now.toISOString().slice(0,10);
          if(this.sent.has(key))continue;
          if(await mail(owner.email,'PeopleOS daily review','Pending items: '+d.leaves+' leave, '+d.expenses+' expense, '+d.corrections+' attendance and '+d.exits+' resignation requests. Open your workspace to review.',key))this.sent.add(key);
          else console.error('Daily email delivery failed');
        }
      }
    } catch {console.error('Daily reminder job failed');} finally {this.busy=false;}
  }
}
@Module({providers:[DailyMail],imports:[PrismaModule,AuthModule],controllers:[DeskController]})
export class FounderModule {}
