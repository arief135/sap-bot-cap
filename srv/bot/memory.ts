import { HumanMessage, AIMessage, SystemMessage, BaseMessage } from '@langchain/core/messages';
import cds from '@sap/cds';

export interface ConversationThreadRecord {
  ID: string;
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername?: string;
  messageCount: number;
  lastActivityAt?: string;
}

export interface ConversationMessageRecord {
  ID: string;
  thread_ID: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  toolName?: string;
  createdAt: string;
}

/**
 * Find or create a ConversationThread for the given Telegram user.
 */
export async function getOrCreateThread(
  telegramUserId: string,
  telegramChatId: string,
  telegramUsername?: string,
): Promise<ConversationThreadRecord> {
  const db = await cds.connect.to('db');

  let thread = await db.run(
    SELECT.one.from('sap.support.agent.ConversationThread').where({ telegramUserId }),
  ) as ConversationThreadRecord | null;

  if (!thread) {
    const ID = crypto.randomUUID();
    await db.run(
      INSERT.into('sap.support.agent.ConversationThread').entries({
        ID,
        telegramUserId,
        telegramChatId,
        telegramUsername: telegramUsername ?? null,
        messageCount: 0,
        lastActivityAt: new Date().toISOString(),
      }),
    );
    thread = (await db.run(
      SELECT.one.from('sap.support.agent.ConversationThread').where({ ID }),
    )) as ConversationThreadRecord;
  }

  return thread!;
}

/**
 * Load the last `limit` messages for a thread and convert them to
 * LangChain BaseMessage instances for use as conversation history.
 */
export async function loadHistory(
  threadId: string,
  limit = 20,
): Promise<BaseMessage[]> {
  const db = await cds.connect.to('db');

  // Fetch the last `limit` messages ordered by creation time
  const rows = await db.run(
    SELECT.from('sap.support.agent.ConversationMessage')
      .where({ thread_ID: threadId })
      .orderBy('createdAt asc')
      .limit(limit, 0),
  ) as ConversationMessageRecord[];

  return rows.map((row) => {
    switch (row.role) {
      case 'user':
        return new HumanMessage(row.content);
      case 'assistant':
        return new AIMessage(row.content);
      case 'system':
        return new SystemMessage(row.content);
      default:
        return new AIMessage(`[${row.toolName ?? 'tool'}]: ${row.content}`);
    }
  });
}

/**
 * Persist a new message and update the thread's activity metadata.
 */
export async function saveMessage(
  threadId: string,
  role: ConversationMessageRecord['role'],
  content: string,
  toolName?: string,
): Promise<void> {
  const db = await cds.connect.to('db');

  await db.run(
    INSERT.into('sap.support.agent.ConversationMessage').entries({
      ID: crypto.randomUUID(),
      thread_ID: threadId,
      role,
      content,
      toolName: toolName ?? null,
      createdAt: new Date().toISOString(),
    }),
  );

  await db.run(
    UPDATE('sap.support.agent.ConversationThread')
      .set({
        messageCount: { '+=': 1 },
        lastActivityAt: new Date().toISOString(),
      })
      .where({ ID: threadId }),
  );
}
