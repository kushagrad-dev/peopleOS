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
