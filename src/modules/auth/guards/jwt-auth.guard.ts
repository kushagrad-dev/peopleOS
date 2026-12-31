
import { Injectable, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  async canActivate(context:ExecutionContext) {
    const authenticated=await super.canActivate(context);
    const request=context.switchToHttp().getRequest();
    if(request.user?.enrollMfa && !['/api/auth/security','/api/auth/security/setup','/api/auth/security/confirm'].includes(request.path))
      throw new ForbiddenException('Set up your authenticator before continuing');
    return authenticated === true;
  }
}
