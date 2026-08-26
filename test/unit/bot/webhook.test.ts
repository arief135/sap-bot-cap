import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// ── Hoist mock state ──────────────────────────────────────────────────────────
const { mockDbRun, mockRunAgent, mockGetOrCreateThread, mockSaveMessage, mockFetch } =
  vi.hoisted(() => ({
    mockDbRun: vi.fn(),
    mockRunAgent: vi.fn(),
    mockGetOrCreateThread: vi.fn(),
    mockSaveMessage: vi.fn(),
    mockFetch: vi.fn(),
  }));

vi.mock('@sap/cds', () => ({
  default: {
    connect: {
      to: vi.fn().mockResolvedValue({ run: mockDbRun }),
    },
    log: vi.fn().mockReturnValue({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  },
}));

vi.mock('../../../srv/bot/agent.js', () => ({
  runAgent: mockRunAgent,
}));

vi.mock('../../../srv/bot/memory.js', () => ({
  getOrCreateThread: mockGetOrCreateThread,
  saveMessage: mockSaveMessage,
}));

// Stub global fetch used for sending Telegram messages
(globalThis as any).fetch = mockFetch;

// ── CDS globals ────────────────────────────────────────────────────────────────
const chainable: any = new Proxy({}, { get: () => (..._: any[]) => chainable });
(globalThis as any).SELECT = {
  one: { from: vi.fn().mockReturnValue(chainable) },
  from: vi.fn().mockReturnValue(chainable),
};
(globalThis as any).INSERT = { into: vi.fn().mockReturnValue({ entries: vi.fn() }) };
(globalThis as any).UPDATE = vi.fn().mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn() }) });

import { registerWebhook } from '../../../srv/bot/webhook.js';

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeApp() {
  const app = express();
  app.use(express.json());
  registerWebhook(app);
  return app;
}

function makeUpdate(overrides: Record<string, any> = {}) {
  return {
    update_id: 1,
    message: {
      message_id: 100,
      from: { id: 42, is_bot: false, first_name: 'Alice', username: 'alice' },
      chat: { id: 42, type: 'private' },
      text: 'Hello bot',
      date: Math.floor(Date.now() / 1000),
    },
    ...overrides,
  };
}

const BOT_CONFIG = { telegramToken: 'test-token', webhookSecret: undefined };
const THREAD = { ID: 'thread-abc', telegramUserId: '42', telegramChatId: '42', messageCount: 0 };

describe('Telegram webhook POST /telegram/webhook', () => {
  let app: ReturnType<typeof makeApp>;

  beforeEach(() => {
    app = makeApp();
    mockDbRun.mockReset().mockResolvedValue(null);
    mockRunAgent.mockReset().mockResolvedValue('Bot reply text');
    mockGetOrCreateThread.mockReset().mockResolvedValue(THREAD);
    mockSaveMessage.mockReset().mockResolvedValue(undefined);
    mockFetch.mockReset().mockResolvedValue({ ok: true, status: 200 });
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
  });

  it('always responds 200 immediately', async () => {
    const res = await request(app)
      .post('/telegram/webhook')
      .send(makeUpdate());

    expect(res.status).toBe(200);
  });

  it('ignores update when message has no text', async () => {
    const update = makeUpdate({ message: { ...makeUpdate().message, text: undefined } });
    await request(app).post('/telegram/webhook').send(update);

    expect(mockDbRun).not.toHaveBeenCalled();
    expect(mockRunAgent).not.toHaveBeenCalled();
  });

  it('ignores update when there is no message at all', async () => {
    await request(app).post('/telegram/webhook').send({ update_id: 1 });

    expect(mockDbRun).not.toHaveBeenCalled();
    expect(mockRunAgent).not.toHaveBeenCalled();
  });

  it('rejects request with wrong webhook secret token and does nothing', async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'correct-secret';

    await request(app)
      .post('/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'wrong-secret')
      .send(makeUpdate());

    expect(mockRunAgent).not.toHaveBeenCalled();
  });

  it('accepts request with correct webhook secret token', async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'correct-secret';
    // First DB call: active BotConfig; second: authorized user check
    mockDbRun
      .mockResolvedValueOnce(BOT_CONFIG)
      .mockResolvedValueOnce({ telegramUserId: '42', active: true });

    await request(app)
      .post('/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'correct-secret')
      .send(makeUpdate());

    expect(mockRunAgent).toHaveBeenCalledOnce();
  });

  it('does nothing when bot is not configured (no active BotConfig)', async () => {
    mockDbRun.mockResolvedValue(null); // no BotConfig

    await request(app).post('/telegram/webhook').send(makeUpdate());

    // No further processing should happen
    expect(mockRunAgent).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('sends an unauthorized message and skips agent when user is not authorized', async () => {
    // BotConfig found, but no authorized user or group
    mockDbRun
      .mockResolvedValueOnce(BOT_CONFIG) // BotConfig SELECT
      .mockResolvedValueOnce(null)        // AuthorizedUser SELECT → not found
      // group check omitted for private chat
    ;

    await request(app).post('/telegram/webhook').send(makeUpdate());

    expect(mockRunAgent).not.toHaveBeenCalled();
    // Should send an "not authorized" message via Telegram API
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain('sendMessage');
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.text).toContain('not authorized');
  });

  it('runs agent and sends reply when user is authorized by user ID', async () => {
    mockDbRun
      .mockResolvedValueOnce(BOT_CONFIG)
      .mockResolvedValueOnce({ telegramUserId: '42', active: true }); // authorized user

    await request(app).post('/telegram/webhook').send(makeUpdate());

    expect(mockRunAgent).toHaveBeenCalledWith('42', THREAD.ID, 'Hello bot');
    expect(mockSaveMessage).toHaveBeenCalledTimes(2); // user msg + assistant reply
    expect(mockFetch).toHaveBeenCalledOnce(); // send reply
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.text).toBe('Bot reply text');
  });

  it('runs agent when user is authorized via an authorized group', async () => {
    const groupUpdate = makeUpdate({
      message: {
        ...makeUpdate().message,
        from: { id: 99, is_bot: false, first_name: 'Bob' },
        chat: { id: -1001, type: 'group' },
      },
    });

    mockDbRun
      .mockResolvedValueOnce(BOT_CONFIG)
      .mockResolvedValueOnce(null)  // user not in AuthorizedUser
      .mockResolvedValueOnce({ telegramGroupId: '-1001', active: true }); // authorized group

    await request(app).post('/telegram/webhook').send(groupUpdate);

    expect(mockRunAgent).toHaveBeenCalledOnce();
  });

  it('persists user message and assistant reply to conversation thread', async () => {
    mockDbRun
      .mockResolvedValueOnce(BOT_CONFIG)
      .mockResolvedValueOnce({ telegramUserId: '42', active: true });

    await request(app).post('/telegram/webhook').send(makeUpdate());

    expect(mockGetOrCreateThread).toHaveBeenCalledWith('42', '42', 'alice');
    expect(mockSaveMessage).toHaveBeenNthCalledWith(1, THREAD.ID, 'user', 'Hello bot');
    expect(mockSaveMessage).toHaveBeenNthCalledWith(2, THREAD.ID, 'assistant', 'Bot reply text');
  });
});
