import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.services';
import { AssistantService } from './assistant.service';
import { searchTerms, synthesize } from './policy-search';

describe('AssistantService', () => {
  const user = { tenantId: 'tenant-1', userId: 'user-1', role: Role.EMPLOYEE, email: 'test@example.test' };
  const tx = { $queryRaw: jest.fn(), tenant: { findUnique: jest.fn() } };
  const prisma = { inTenant: jest.fn((_id, fn) => fn(tx)) } as unknown as PrismaService;
  const service = new AssistantService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('limits search terms and rejects empty queries without reading the database', async () => {
    expect(searchTerms('What is the leave policy?')).toEqual(['leave']);
    expect(searchTerms('a '.repeat(100))).toEqual([]);
    expect((await service.ask(user, { question: 'what is the policy' })).sources).toEqual([]);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns scoped evidence without model calls by default', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: 'p1', title: 'Leave', content: 'Annual leave is available.' }]);
    const result = await service.ask(user, { question: 'annual leave' });
    expect(prisma.inTenant).toHaveBeenCalledWith(user.tenantId, expect.any(Function));
    expect(result.mode).toBe('extractive');
    expect(result.sources[0].id).toBe('p1');
    expect(tx.tenant.findUnique).not.toHaveBeenCalled();
  });

  it('never calls a model when the workspace has not opted in', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: 'p1', title: 'Leave', content: 'Annual leave is available.' }]);
    tx.tenant.findUnique.mockResolvedValue({ assistantAiEnabled: false });
    const result = await service.ask(user, { question: 'annual leave', useModel: true });
    expect(result.mode).toBe('extractive');
  });

  it('rejects employee access to HR read and write tools', () => {
    expect(() => service.teamSummary(user)).toThrow(ForbiddenException);
    expect(() => service.listPolicies(user)).toThrow(ForbiddenException);
    expect(() => service.setSettings(user, true)).toThrow(ForbiddenException);
    expect(prisma.inTenant).not.toHaveBeenCalled();
  });
});

describe('optional policy synthesis', () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; jest.restoreAllMocks(); });

  it('sends only the question and policy excerpts, with no write tools or stored response', async () => {
    process.env.PEOPLEOS_AI_ENABLED = 'true';
    process.env.OPENAI_API_KEY = 'mock-key';
    process.env.OPENAI_MODEL = 'mock-model';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'See Leave.' }] }] }),
    } as Response);
    expect(await synthesize('leave?', [{ id: 'private-id', title: 'Leave', excerpt: 'Policy text' }])).toBe('See Leave.');
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.store).toBe(false);
    expect(body.tools).toBeUndefined();
    expect(body.input).not.toContain('private-id');
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await synthesize('leave?', [])).toBeNull();
  });
});
