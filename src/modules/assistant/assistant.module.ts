import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
