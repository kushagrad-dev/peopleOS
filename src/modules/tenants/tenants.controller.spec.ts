
import { Test, TestingModule } from '@nestjs/testing';
import { TenantsController } from './tenants.controller';
import { PrismaService } from '../../prisma/prisma.services';

describe('TenantsController', () => {
  let controller: TenantsController;

  const prismaMock = {
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TenantsController],
      providers: [{ provide: PrismaService, useValue: prismaMock }],
    }).compile();

    controller = module.get<TenantsController>(TenantsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
