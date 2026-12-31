import { failedJob } from "../../metrics";
import { createTransport } from "nodemailer";
import { PrismaService } from "../../prisma/prisma.services";

export async function deliver(email: string, subject: string, text: string) {
  if (!process.env.SMTP_URL) return false;
  try {
    const transport = createTransport(process.env.SMTP_URL, {
      from: process.env.MAIL_FROM ?? "PeopleOS <no-reply@peopleos.test>",
    });
    const receipt = await transport.sendMail({
      to: { address: email, name: "" },
      subject,
      text,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    return receipt.accepted.length > 0;
  } catch {
    failedJob();
    console.warn("PeopleOS email delivery failed");
    return false;
  }
}

// Sign-in and scheduled delivery share one atomic daily claim. Only counts are included in the message.
export async function remind(
  prisma: PrismaService,
  tenantId: string,
  userId: string,
) {
  if (!process.env.SMTP_URL) return;
  const claimedAt = new Date();
  const recipient = await prisma.inTenant(tenantId, async (tx) => {
    const where = { tenantId, userId, readAt: null };
    const unread = await tx.leaveNotification.count({ where });
    if (!unread) return;
    const result = await tx.user.updateMany({
      where: {
        id: userId,
        tenantId,
        status: "ACTIVE",
        emailNotices: true,
        OR: [
          { lastDigest: null },
          { lastDigest: { lt: new Date(Date.now() - 86400000) } },
        ],
      },
      data: { lastDigest: claimedAt },
    });
    if (result.count) {
      const person = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true },
      });
      return { email: person.email, unread };
    }
  });
  if (
    recipient &&
    !(await deliver(
      recipient.email,
      "PeopleOS reminders",
      "You have " +
        recipient.unread +
        " unread leave updates. Sign in to review them.",
    ))
  ) {
    await prisma.inTenant(tenantId, (tx) =>
      tx.user.updateMany({
        where: { tenantId, id: userId, lastDigest: claimedAt },
        data: { lastDigest: null },
      }),
    );
  }
}

// A claim expires automatically after a worker stops. Delivery is at least once.
export async function dispatchDecisions(prisma:PrismaService, tenantId:string) {
  if(!process.env.SMTP_URL)return;
  const queued=await prisma.inTenant(tenantId, tx=>tx.leaveNotification.findMany({
    where:{tenantId,mailDue:{lte:new Date()},mailedAt:null,mailAttempts:{lt:5}},
    orderBy:{mailDue:'asc'},take:25,select:{id:true},
  }));
  for(const {id} of queued) {
    const claim=await prisma.inTenant(tenantId,async tx=>{
      const taken=await tx.leaveNotification.updateMany({
        where:{tenantId,id,mailDue:{lte:new Date()},mailedAt:null,mailAttempts:{lt:5}},
        data:{mailDue:new Date(Date.now()+300000),mailAttempts:{increment:1}},
      });
      if(!taken.count)return;
      return tx.leaveNotification.findUniqueOrThrow({where:{id},select:{mailAttempts:true,event:true,
        user:{select:{status:true,email:true,emailNotices:true}}}});
    });
    if(!claim) continue;
    const enabled=claim.user.emailNotices && claim.user.status==='ACTIVE';
    const sent=enabled && await deliver(claim.user.email,'Leave request update','Your leave request was '+claim.event.toLowerCase()+'. Sign in for details.');
    const retry=enabled && !sent && claim.mailAttempts<5;
    await prisma.inTenant(tenantId,tx=>tx.leaveNotification.updateMany({
      where:{tenantId,id,mailAttempts:claim.mailAttempts},
      data:{mailedAt:sent?new Date():null,mailDue:retry?new Date(Date.now()+60000*2**claim.mailAttempts):null},
    }));
    if(enabled && !sent && !retry) console.warn('Leave email retry budget exhausted');
  }
}
