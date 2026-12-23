
import { Test, TestingModule } from '@nestjs/testing';
import { DepartmentsController } from './departments.controller';
import { PrismaService } from '../../prisma/prisma.services';

describe('DepartmentsController', () => {
  let controller: DepartmentsController;

  const prismaMock = {
    department: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    employee: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DepartmentsController],
      providers: [
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    controller = module.get<DepartmentsController>(
      DepartmentsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
