import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Module, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { IsEmail, IsUUID, Length, Matches } from 'class-validator';
import { randomBytes, createHash } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.services';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { AuthRateLimitGuard } from '../auth/guards/auth-rate-limit.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser, type AuthenticatedUser as Actor } from '../auth/decorators/current-user.decorator';
import { mail } from '../founder/mail';

class Email {
  @IsUUID() tenantId!:string;
  @IsEmail() email!:string;
}
class Reset {
  @IsUUID() tenantId!:string;
  @Matches(/^[a-f0-9]{64}$/) code!:string;
  @Length(10,72) password!:string;
}
class Logo { @Length(0,80000) logo!:string; }
class Feedback { @Length(3,600) message!:string; }
const digest=(code:string)=>createHash('sha256').update(code).digest('hex');
function owner(a:Actor){if(a.role!=='OWNER')throw new ForbiddenException();}

@Controller('recovery')
@UseGuards(AuthRateLimitGuard)
export class RecoveryController {
  constructor(private db:PrismaService){}
  @Post('request')
  async request(@Body() b:Email){
    if(!process.env.MAIL_FROM||!process.env.RESEND_API_KEY)throw new ServiceUnavailableException('Email is not configured.');
    const {tenantId}=b;
    const code=randomBytes(32).toString('hex');
    const user=await this.db.inTenant(tenantId,async tx=>{
      const u=await tx.user.findFirst({where:{tenantId,email:b.email.toLowerCase(),status:'ACTIVE'},select:{id:true,email:true}});
      if(!u)return null;
      const data={digest:digest(code),expires:new Date(Date.now()+900000)};
      await tx.recovery.upsert({where:{tenantId_userId:{tenantId,userId:u.id}},create:{tenantId,userId:u.id,...data},update:data});
      return u;
    });
    if(user)void mail(user.email,'PeopleOS password recovery','Your single-use code expires in 15 minutes. If you did not request it, ignore this email.\n'+code,digest(code)).then(ok=>{if(!ok)console.error('Recovery delivery failed')}).catch(()=>console.error('Recovery delivery failed'));
    return {accepted:true};
  }
  @Post('reset')
  async reset(@Body() b:Reset){
    if(Buffer.byteLength(b.password)>72)throw new BadRequestException();
    const tenantId=b.tenantId, hash=digest(b.code);
    const token=await this.db.inTenant(tenantId,tx=>tx.recovery.findFirst({where:{tenantId,digest:hash,expires:{gt:new Date()}}}));
    if(!token)throw new BadRequestException('Invalid or expired code.');
    const passwordHash=await bcrypt.hash(b.password,12);
    return this.db.inTenant(tenantId,async tx=>{
      const scope={tenantId,userId:token.userId};
      const consumed=await tx.recovery.deleteMany({where:{...scope,digest:hash,expires:{gt:new Date()}}});
      if(!consumed.count)throw new BadRequestException();
      await tx.user.updateMany({where:{tenantId,id:token.userId},data:{passwordHash}});
      await tx.authSession.updateMany({where:scope,data:{revokedAt:new Date()}});
      return {reset:true};
    });
  }
}

function paymentEnabled(){
  return process.env.STRIPE_TEST_KEY?.startsWith('sk_test_') && process.env.STRIPE_GROWTH_PRICE?.startsWith('price_') &&
    /^https:\/\/[^/?#]+$/.test(process.env.APP_ORIGIN||'');
}
async function stripe(path:string,form?:URLSearchParams,key?:string){
  if(!paymentEnabled())throw new ServiceUnavailableException('Test checkout is disabled.');
  const response=await fetch('https://api.stripe.com/v1/'+path,{
    method:form?'POST':'GET',body:form,signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+process.env.STRIPE_TEST_KEY,'Stripe-Version':'2025-03-31.basil',...(key?{'Idempotency-Key':key}:{})},
  });
  if(!response.ok)throw new ServiceUnavailableException('Checkout provider unavailable.');
  return response.json() as Promise<{
    id:string;url:string;status:string;client_reference_id:string;livemode:boolean;payment_status:string;
    subscription?:{status:string;items:{data:{price:{id:string};current_period_end:number}[]}};
  }>;
}

@Controller('launch')
@UseGuards(JwtAuthGuard)
export class LaunchController {
  constructor(private db:PrismaService){}
  @Get()
  info(@CurrentUser() a:Actor){
    const tenantId=a.tenantId;
    return this.db.inTenant(tenantId,async tx=>{
      const config=await tx.workspaceOption.findUnique({where:{tenantId},select:{logo:true,trialEnd:true,paidThrough:true}});
      const feedback=a.role==='OWNER'?await tx.feedback.findMany({where:{tenantId},orderBy:{created:'desc'},take:20,select:{id:true,message:true}}):[];
      return {config,feedback,checkoutEnabled:!!paymentEnabled()};
    });
  }
  @Post('feedback') @UseGuards(AuthRateLimitGuard)
  feedback(@CurrentUser() a:Actor,@Body() b:Feedback){
    return this.db.inTenant(a.tenantId,tx=>tx.feedback.create({data:{tenantId:a.tenantId,userId:a.userId,message:b.message.trim()},select:{id:true}}));
  }
  @Post('logo')
  logo(@CurrentUser() a:Actor,@Body() b:Logo){
    owner(a);
    if(b.logo&&!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(b.logo))throw new BadRequestException('Choose a small PNG.');
    const tenantId=a.tenantId,logo=b.logo||null;
    return this.db.inTenant(tenantId,tx=>tx.workspaceOption.upsert({where:{tenantId},create:{tenantId,logo},update:{logo},select:{tenantId:true}}));
  }
  @Post('checkout')
  async checkout(@CurrentUser() a:Actor){
    owner(a);
    const tenantId=a.tenantId;
    const current=await this.db.inTenant(tenantId,tx=>tx.workspaceOption.findUnique({where:{tenantId}}));
    if(current?.checkout){
      const prior=await stripe('checkout/sessions/'+encodeURIComponent(current.checkout));
      if(prior.status==='open')return {url:prior.url};
      if(prior.status!=='expired')throw new ConflictException('Sync the existing test subscription.');
    }
    const session=await stripe('checkout/sessions',new URLSearchParams({
      mode:'subscription',client_reference_id:tenantId,'line_items[0][price]':process.env.STRIPE_GROWTH_PRICE||'',
      'line_items[0][quantity]':'1',success_url:process.env.APP_ORIGIN+'/#billing',cancel_url:process.env.APP_ORIGIN+'/#billing',
    }),'growth-'+tenantId+'-'+(current?.checkout||'start'));
    if(session.livemode!==false||!session.url?.startsWith('https://checkout.stripe.com/'))throw new BadRequestException();
    const checkout=session.id;
    await this.db.inTenant(tenantId,tx=>tx.workspaceOption.upsert({where:{tenantId},create:{tenantId,checkout},update:{checkout}}));
    return {url:session.url};
  }
  @Post('sync')
  async sync(@CurrentUser() a:Actor){
    owner(a);
    const tenantId=a.tenantId;
    const record=await this.db.inTenant(tenantId,tx=>tx.workspaceOption.findUnique({where:{tenantId}}));
    if(!record?.checkout)throw new ConflictException('Start test checkout first.');
    const session=await stripe('checkout/sessions/'+encodeURIComponent(record.checkout)+'?expand[]=subscription');
    const item=session.subscription?.items.data[0];
    if(session.id!==record.checkout||session.livemode!==false||session.client_reference_id!==tenantId||session.status!=='complete'||!item||
      item.price.id!==process.env.STRIPE_GROWTH_PRICE)throw new ConflictException('Test checkout incomplete.');
    const paidThrough=session.payment_status==='paid' && session.subscription?.status==='active'
      ?new Date(item.current_period_end*1000):null;
    return this.db.inTenant(tenantId,tx=>tx.workspaceOption.updateMany({where:{tenantId,checkout:session.id},data:{paidThrough}}));
  }
  @Post('trial')
  trial(@CurrentUser() a:Actor){
    owner(a);
    const tenantId=a.tenantId;
    return this.db.inTenant(tenantId,async tx=>{
      await tx.workspaceOption.upsert({where:{tenantId},create:{tenantId},update:{}});
      const trialEnd=new Date(Date.now()+14*86400000);
      const r=await tx.workspaceOption.updateMany({where:{tenantId,trialEnd:null,paidThrough:null},data:{trialEnd}});
      if(!r.count)throw new ConflictException('Trial already used.');
      return {trialEnd};
    });
  }
}
@Module({imports:[PrismaModule,AuthModule],controllers:[RecoveryController,LaunchController]})
export class LaunchModule {}
