
import { Test, TestingModule } from '@nestjs/testing';
import { EmployeesController } from './employees.controller';
import { PrismaService } from '../../prisma/prisma.services';

describe('EmployeesController', () => {
  let controller: EmployeesController;

  const prismaMock = {
    employee: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    department: {
      findFirst: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EmployeesController],
      providers: [
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    controller = module.get<EmployeesController>(EmployeesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
