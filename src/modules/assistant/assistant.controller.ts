import { IsIn } from 'class-validator';
import { draftTemplate } from './policy-search';
class LetterRequest {
  @IsIn(['Offer letter','Experience letter','Internship certificate']) kind!:string;
}
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthRateLimitGuard } from '../auth/guards/auth-rate-limit.guard';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateLeaveDto } from '../leaves/dto/create-leave.dto';
import { AssistantService } from './assistant.service';
import { AskDto, AssistantSettingsDto, PolicyDto } from './assistant.dto';

@Controller('assistant')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('policies') @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  list(@CurrentUser() user: AuthenticatedUser) { return this.assistant.listPolicies(user); }

  @Post('policies') @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: PolicyDto) { return this.assistant.savePolicy(user, body); }

  @Patch('policies/:id') @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  edit(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: PolicyDto) {
    return this.assistant.savePolicy(user, body, id);
  }

  @Patch('policies/:id/archive') @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  archive(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) { return this.assistant.archivePolicy(user, id); }

  @Get('settings')
  settings(@CurrentUser() user: AuthenticatedUser) { return this.assistant.settings(user); }

  @Patch('settings') @Roles(Role.OWNER)
  setSettings(@CurrentUser() user: AuthenticatedUser, @Body() body: AssistantSettingsDto) {
    return this.assistant.setSettings(user, body.enabled);
  }

  @Post('letter') @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER) @UseGuards(AuthRateLimitGuard)
  async letter(@CurrentUser() user:AuthenticatedUser,@Body() body:LetterRequest) {
    const settings=await this.assistant.settings(user);
    return {template:settings.enabled ? await draftTemplate(body.kind) : null};
  }

  @Post('ask') @UseGuards(AuthRateLimitGuard)
  ask(@CurrentUser() user: AuthenticatedUser, @Body() body: AskDto) { return this.assistant.ask(user, body); }

  @Get('my-leave')
  myLeave(@CurrentUser() user: AuthenticatedUser) { return this.assistant.myLeaveSummary(user); }

  @Get('team-summary') @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  team(@CurrentUser() user: AuthenticatedUser) { return this.assistant.teamSummary(user); }

  @Post('drafts') @UseGuards(AuthRateLimitGuard)
  draft(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateLeaveDto) { return this.assistant.createDraft(user, body); }

  @Patch('drafts/:id/confirm')
  confirm(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) { return this.assistant.confirmDraft(user, id); }

  @Patch('drafts/:id/discard')
  discard(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) { return this.assistant.discardDraft(user, id); }
}
