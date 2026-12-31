
import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { idleCutoff, needsEnrollment } from '../password-policy';
import { PrismaService } from '../../../prisma/prisma.services';

interface JwtPayload {
  sub: string;
  sid: string;
  tenantId: string;
  email: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      algorithms: ['HS256'],
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload.sid || !payload.sub || !payload.tenantId) {
      throw new UnauthorizedException('Invalid session');
    }
    const session = await this.prisma.inTenant(payload.tenantId, async (tx) => {
      const found = await tx.authSession.findFirst({
      where: {
        id: payload.sid,
        userId: payload.sub,
        tenantId: payload.tenantId,
        revokedAt: null, lastSeen:{gt:idleCutoff()},
        expiresAt: { gt: new Date() },
      },
      include: { user: {include:{tenant:{select:{privilegedMfa:true}}}} },
      });
      if(found && +found.lastSeen < Date.now()-60000)
        await tx.authSession.updateMany({where:{id:found.id,revokedAt:null,lastSeen:found.lastSeen},data:{lastSeen:new Date()}});
      return found;
    });
    const user = session?.user;

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'User account is inactive or no longer exists',
      );
    }

    return {
      enrollMfa:needsEnrollment(user),
      sessionId: session.id,
      userId: user.id,
      tenantId: user.tenantId,
      email: user.email,
      role: user.role,
    };
  }
}
