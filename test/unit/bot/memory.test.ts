import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HumanMessage, AIMessage, SystemMessage } from '@langchain/core/messages';

// ── Hoist mock functions so they are available inside vi.mock factory ────────
const { mockDbRun } = vi.hoisted(() => ({
  mockDbRun: vi.fn(),
}));

vi.mock('@sap/cds', () => ({
  default: {
    connect: {
      to: vi.fn().mockResolvedValue({ run: mockDbRun }),
    },
    log: vi.fn().mockReturnValue({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  },
}));

// ── Install CDS global query builders used by memory.ts ────────────────────
const chainable: any = new Proxy({}, {
  get: () => (..._args: any[]) => chainable,
});

const mockSelectFrom = vi.fn().mockReturnValue(chainable);
const mockSelectOneFrom = vi.fn().mockReturnValue(chainable);

const mockSelect = {
  one: { from: mockSelectOneFrom },
  from: mockSelectFrom,
};
const mockInsertIntoEntries = vi.fn().mockReturnValue('insert-stmt');
const mockInsertInto = vi.fn().mockReturnValue({ entries: mockInsertIntoEntries });
const mockInsert = { into: mockInsertInto };

const mockUpdateSet = vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue('update-stmt') });
const mockUpdate = vi.fn().mockReturnValue({ set: mockUpdateSet });

(globalThis as any).SELECT = mockSelect;
(globalThis as any).INSERT = mockInsert;
(globalThis as any).UPDATE = mockUpdate;

import { loadHistory, getOrCreateThread, saveMessage } from '../../../srv/bot/memory.js';

describe('loadHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps user role to HumanMessage', async () => {
    const rows = [{ role: 'user', content: 'Hello', thread_ID: 't1', ID: '1', createdAt: '' }];
    mockDbRun.mockResolvedValue(rows);

    const messages = await loadHistory('t1', 5);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toBeInstanceOf(HumanMessage);
    expect(messages[0].content).toBe('Hello');
  });

  it('maps assistant role to AIMessage', async () => {
    const rows = [{ role: 'assistant', content: 'World', thread_ID: 't1', ID: '2', createdAt: '' }];
    mockDbRun.mockResolvedValue(rows);

    const messages = await loadHistory('t1', 5);

    expect(messages[0]).toBeInstanceOf(AIMessage);
    expect(messages[0].content).toBe('World');
  });

  it('maps system role to SystemMessage', async () => {
    const rows = [{ role: 'system', content: 'You are helpful', thread_ID: 't1', ID: '3', createdAt: '' }];
    mockDbRun.mockResolvedValue(rows);

    const messages = await loadHistory('t1', 5);

    expect(messages[0]).toBeInstanceOf(SystemMessage);
    expect(messages[0].content).toBe('You are helpful');
  });

  it('maps unknown/tool role to AIMessage with prefix', async () => {
    const rows = [{ role: 'tool', content: 'result data', toolName: 'reset-password', thread_ID: 't1', ID: '4', createdAt: '' }];
    mockDbRun.mockResolvedValue(rows);

    const messages = await loadHistory('t1', 5);

    expect(messages[0]).toBeInstanceOf(AIMessage);
    expect(String(messages[0].content)).toBe('[reset-password]: result data');
  });

  it('uses "tool" as fallback prefix when toolName is absent', async () => {
    const rows = [{ role: 'tool', content: 'data', toolName: undefined, thread_ID: 't1', ID: '5', createdAt: '' }];
    mockDbRun.mockResolvedValue(rows);

    const messages = await loadHistory('t1', 5);

    expect(String(messages[0].content)).toBe('[tool]: data');
  });

  it('returns empty array when no messages exist', async () => {
    mockDbRun.mockResolvedValue([]);

    const messages = await loadHistory('t1', 10);

    expect(messages).toHaveLength(0);
  });

  it('returns messages in the order returned by the DB', async () => {
    const rows = [
      { role: 'user', content: 'msg1', thread_ID: 't1', ID: 'a', createdAt: '' },
      { role: 'assistant', content: 'msg2', thread_ID: 't1', ID: 'b', createdAt: '' },
    ];
    mockDbRun.mockResolvedValue(rows);

    const messages = await loadHistory('t1', 20);

    expect(messages).toHaveLength(2);
    expect(messages[0].content).toBe('msg1');
    expect(messages[1].content).toBe('msg2');
  });
});

describe('getOrCreateThread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns existing thread when found in DB', async () => {
    const existingThread = {
      ID: 'thread-123',
      telegramUserId: 'user-1',
      telegramChatId: 'chat-1',
      messageCount: 5,
    };
    mockDbRun.mockResolvedValueOnce(existingThread);

    const result = await getOrCreateThread('user-1', 'chat-1', 'testuser');

    expect(result).toEqual(existingThread);
    // Only one DB call (the SELECT — no insert)
    expect(mockDbRun).toHaveBeenCalledTimes(1);
  });

  it('creates a new thread when none exists and returns it', async () => {
    const newThread = {
      ID: 'new-uuid',
      telegramUserId: 'user-2',
      telegramChatId: 'chat-2',
      messageCount: 0,
    };
    // First call: SELECT returns null (not found)
    // Second call: INSERT
    // Third call: SELECT after insert returns new thread
    mockDbRun
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(undefined)  // INSERT
      .mockResolvedValueOnce(newThread); // SELECT after insert

    const result = await getOrCreateThread('user-2', 'chat-2');

    expect(result).toEqual(newThread);
    expect(mockDbRun).toHaveBeenCalledTimes(3);
  });

  it('sets telegramUsername to null when not provided during creation', async () => {
    mockDbRun
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ ID: 'x', telegramUserId: 'u', telegramChatId: 'c', messageCount: 0 });

    await getOrCreateThread('u', 'c');

    // The INSERT entries call should have telegramUsername: null
    expect(mockInsertIntoEntries).toHaveBeenCalled();
    const insertedData = mockInsertIntoEntries.mock.calls[0][0];
    expect(insertedData.telegramUsername).toBeNull();
  });
});

describe('saveMessage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inserts a message and updates thread message count', async () => {
    mockDbRun.mockResolvedValue(undefined);

    await saveMessage('thread-1', 'user', 'Hello there');

    // Two DB calls: INSERT + UPDATE
    expect(mockDbRun).toHaveBeenCalledTimes(2);
  });

  it('includes toolName in the insert when provided', async () => {
    mockDbRun.mockResolvedValue(undefined);

    await saveMessage('thread-1', 'tool', 'reset done', 'reset-password');

    expect(mockInsertIntoEntries).toHaveBeenCalled();
    const insertedData = mockInsertIntoEntries.mock.calls[0][0];
    expect(insertedData.toolName).toBe('reset-password');
  });

  it('sets toolName to null when not provided', async () => {
    mockDbRun.mockResolvedValue(undefined);

    await saveMessage('thread-1', 'assistant', 'I can help');

    expect(mockInsertIntoEntries).toHaveBeenCalled();
    const insertedData = mockInsertIntoEntries.mock.calls[0][0];
    expect(insertedData.toolName).toBeNull();
  });
});
