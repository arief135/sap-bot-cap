/**
 * Integration tests for ManagementService.
 *
 * Uses cds.test() which spins up an in-memory SQLite server before all tests
 * and shuts it down after. Data is seeded via cds.db to bypass draft mode
 * and readonly restrictions on the OData layer.
 */

// CDS_TYPESCRIPT tells CDS to discover .ts service implementations.
process.env.CDS_TYPESCRIPT = 'true';

import cds from '@sap/cds';
import { describe, it, expect, beforeAll } from 'vitest';

// Force in-memory SQLite and enable the auto-deploy feature. Must happen
// after the cds import but before cds.test() registers the server hooks.
cds.env.add({
  features: { in_memory_db: true },
  requires: { db: { credentials: { url: ':memory:' } } },
});

// Intercept loading of the custom server bootstrap (srv/server.ts). That
// file imports LangChain, Telegraf, etc. which are unrelated to service
// integration tests. We return CDS's own default server instead.
{
  const orig = (cds.utils as any).import.bind(cds.utils);
  (cds.utils as any).import = (cds.utils as any)._import = (id: string) => {
    if (typeof id === 'string' && id.endsWith('server.ts')) {
      return Promise.resolve(cds.server);
    }
    return orig(id);
  };
}

// Must be called after the patches above but before any describe/it blocks
// so cds.test() can register its own beforeAll/afterAll hooks.
const { GET, POST } = cds.test(__dirname + '/../..');

const MGMT = '/management';

// Helper: insert a BotConfig row directly into the database
async function insertBotConfig(overrides: Record<string, any> = {}) {
  const db = await cds.connect.to('db');
  const ID = crypto.randomUUID();
  await db.run(
    INSERT.into('sap.support.agent.BotConfig').entries({
      ID,
      name: 'Test Bot',
      telegramToken: 'tok-test',
      ollamaBaseUrl: 'http://localhost:11434',
      ollamaModel: 'llama3.2',
      active: false,
      maxContextMessages: 10,
      ...overrides,
    }),
  );
  return ID;
}

// Helper: insert a ConversationThread row directly
async function insertThread(telegramUserId: string) {
  const db = await cds.connect.to('db');
  const ID = crypto.randomUUID();
  await db.run(
    INSERT.into('sap.support.agent.ConversationThread').entries({
      ID,
      telegramUserId,
      telegramChatId: `chat-${telegramUserId}`,
      messageCount: 0,
    }),
  );
  return ID;
}

// Helper: insert a ConversationMessage row directly
async function insertMessage(threadId: string, role: string, content: string) {
  const db = await cds.connect.to('db');
  const ID = crypto.randomUUID();
  await db.run(
    INSERT.into('sap.support.agent.ConversationMessage').entries({
      ID,
      thread_ID: threadId,
      role,
      content,
      createdAt: new Date().toISOString(),
    }),
  );
  return ID;
}

describe('ManagementService', () => {
  // Set up CDS globals (SELECT, INSERT, etc.) once the cds.test() server is running
  beforeAll(async () => {
    // These globals are provided by the CDS runtime once connected
    await cds.connect.to('db');
  });

  describe('BotConfig: activate action', () => {
    it('sets active=true on the targeted config and deactivates all others', async () => {
      const id1 = await insertBotConfig({ name: 'Config 1' });
      const id2 = await insertBotConfig({ name: 'Config 2' });

      // activate() has no return type in the CDS definition → OData returns 204
      const { status } = await POST(
        `${MGMT}/BotConfig(${id1})/ManagementService.activate`,
      );
      expect(status).toBe(204);

      const db = await cds.connect.to('db');
      const cfg1 = await db.run(SELECT.one.from('sap.support.agent.BotConfig').where({ ID: id1 }));
      const cfg2 = await db.run(SELECT.one.from('sap.support.agent.BotConfig').where({ ID: id2 }));
      expect(cfg1.active).toBeTruthy();
      expect(cfg2.active).toBeFalsy();
    });

    it('activates the config without error', async () => {
      const id = await insertBotConfig({ name: 'Activate me' });
      // activate() has no return type → 204 No Content
      const { status } = await POST(`${MGMT}/BotConfig(${id})/ManagementService.activate`);
      expect(status).toBe(204);
    });
  });

  describe('updateBotSecrets action', () => {
    it('succeeds (204) for a known config ID', async () => {
      const id = await insertBotConfig({ name: 'Secret Bot' });

      // updateBotSecrets has no return type → 204 No Content.
      // Note: BotConfig in the service excludes telegramToken/webhookSecret, so
      // this action tests that the unbound action is reachable and runs without error.
      const { status } = await POST(`${MGMT}/updateBotSecrets`, {
        configId: id,
        token: 'new-secret-token',
        webhookSecret: 'wh-secret-xyz',
      });

      expect(status).toBe(204);
    });
  });

  describe('resetConversation action', () => {
    it('returns a "No conversation" message when no thread exists for the user', async () => {
      const { data } = await POST(`${MGMT}/resetConversation`, {
        telegramUserId: 'non-existent-user',
      });
      expect(data.value).toContain('No conversation');
    });

    it('deletes all messages and replies with a reset confirmation', async () => {
      const threadId = await insertThread('user-reset-test');
      await insertMessage(threadId, 'user', 'Hello');
      await insertMessage(threadId, 'assistant', 'Hi there');

      const { data } = await POST(`${MGMT}/resetConversation`, {
        telegramUserId: 'user-reset-test',
      });
      expect(data.value).toContain('reset');

      // Verify messages are deleted
      const db = await cds.connect.to('db');
      const msgs = await db.run(
        SELECT.from('sap.support.agent.ConversationMessage').where({ thread_ID: threadId }),
      );
      expect(msgs).toHaveLength(0);
    });
  });

  describe('getBotStatus function', () => {
    it('returns active:false when no BotConfig is active', async () => {
      // Deactivate all existing configs
      const db = await cds.connect.to('db');
      await db.run(UPDATE('sap.support.agent.BotConfig').set({ active: false }));

      const { data } = await GET(`${MGMT}/getBotStatus()`);
      expect(data.active).toBe(false);
      expect(data.configName).toBeNull();
    });

    it('returns active:true, configName and model when a BotConfig is activated', async () => {
      const id = await insertBotConfig({ name: 'Status Bot', ollamaModel: 'gemma3' });
      await POST(`${MGMT}/BotConfig(${id})/ManagementService.activate`);

      const { data } = await GET(`${MGMT}/getBotStatus()`);
      expect(data.active).toBe(true);
      expect(data.configName).toBe('Status Bot');
      expect(data.model).toBe('gemma3');
    });

    it('returns numeric threadCount and messageCount', async () => {
      const { data } = await GET(`${MGMT}/getBotStatus()`);
      expect(typeof data.threadCount).toBe('number');
      expect(typeof data.messageCount).toBe('number');
      expect(data.threadCount).toBeGreaterThanOrEqual(0);
      expect(data.messageCount).toBeGreaterThanOrEqual(0);
    });
  });

  describe('McpServer: testConnection action', () => {
    it('returns 404 error when the McpServer ID does not exist', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const res = await POST(
        `${MGMT}/McpServer(${fakeId})/ManagementService.testConnection`,
      ).catch((e: any) => e.response ?? e);

      expect(res.status).toBe(404);
    });
  });
});
