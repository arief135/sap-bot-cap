namespace id.apnv.sap.bot;

using {
    cuid,
    managed
} from '@sap/cds/common';

type UserRole    : String(20) enum {
    admin = 'admin';
    user = 'user';
}

type MessageRole : String(20) enum {
    user = 'user';
    system = 'system';
}

// ─── Bot Configuration ───────────────────────────────────────────────────────

/**
 * Singleton-style configuration for the Telegram bot.
 * Only one record should be "active" at a time.
 */
entity BotConfig : cuid, managed {
    name               : String(100) default 'default';
    telegramToken      : String(200);
    webhookSecret      : String(200);
    ollamaBaseUrl      : String(300) default 'http://localhost:11434';
    ollamaModel        : String(100) default 'llama3.2';
    systemPrompt       : LargeString;
    active             : Boolean default false;
    maxContextMessages : Integer default 20;
}

// ─── Authorization ────────────────────────────────────────────────────────────

/** Telegram users authorized to interact with the bot. */
entity AuthorizedUser : cuid, managed {
    telegramUserId   : String(50) not null;
    telegramUsername : String(100);
    displayName      : String(200);
    role             : UserRole default 'user';
    active           : Boolean default true;
    notes            : String(500);
}

/** Telegram groups/chats from which the bot accepts messages. */
entity AuthorizedGroup : cuid, managed {
    telegramGroupId : String(50) not null;
    groupName       : String(200);
    active          : Boolean default true;
    notes           : String(500);
}

// ─── MCP Server Registry ──────────────────────────────────────────────────────

/**
 * External MCP servers providing tools (e.g. reset-password, unlock-user).
 * Transport is HTTP/SSE.
 */
entity McpServer : cuid, managed {
    name        : String(100) not null;
    description : String(500);
    baseUrl     : String(500) not null;
    ssePath     : String(200) default '/sse';
    messagePath : String(200) default '/message';
    apiKey      : String(200);
    active      : Boolean default true;
}

// ─── Conversation History ────────────────────────────────────────────────────

/** One thread per Telegram user (across all chats). */
entity ConversationThread : cuid, managed {
    telegramUserId   : String(50) not null;
    telegramChatId   : String(50) not null;
    telegramUsername : String(100);
    summary          : String(1000);
    lastActivityAt   : Timestamp;
    messageCount     : Integer default 0;
    messages         : Composition of many ConversationMessage
                           on messages.thread = $self;
}

/** Individual messages within a conversation thread. */
entity ConversationMessage : cuid {
    thread     : Association to ConversationThread not null;
    role       : MessageRole not null;
    content    : LargeString not null;
    toolName   : String(100);
    toolInput  : LargeString;
    tokenCount : Integer;
    createdAt  : Timestamp @cds.on.insert: $now;
}
