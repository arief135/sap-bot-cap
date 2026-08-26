import type { Application, Request, Response } from 'express';
import cds from '@sap/cds';
import { BotConfig } from '#cds-models/id/apnv/sap/bot';
import { send } from 'process';

const log = cds.log('telegram-webhook');

interface TelegramUpdate {
    update_id: number;
    message?: TelegramMessage;
}

interface TelegramMessage {
    message_id: number;
    from?: TelegramUser;
    chat: TelegramChat;
    text?: string;
    date: number;
}

interface TelegramUser {
    id: number;
    is_bot: boolean;
    first_name: string;
    last_name?: string;
    username?: string;
}

interface TelegramChat {
    id: number;
    type: 'private' | 'group' | 'supergroup' | 'channel';
    title?: string;
    username?: string;
}

interface BotConfigRecord {
    telegramToken: string;
    webhookSecret?: string;
}

interface AuthorizedUserRecord {
    telegramUserId: string;
    active: boolean;
}

interface AuthorizedGroupRecord {
    telegramGroupId: string;
    active: boolean;
}

/**
 * Send a reply back to Telegram.
 */
async function sendMessage(token: string, chatId: number, text: string): Promise<void> {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const body = JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' });

    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
    });

    if (!res.ok) {
        const err = await res.text();
        log.error(`Telegram sendMessage failed: ${res.status} ${err}`);
    }
}

/**
 * Check if the message sender is authorized.
 * A user is authorized if:
 *  - their Telegram user ID is in AuthorizedUser with active=true, OR
 *  - the chat is a group that is in AuthorizedGroup with active=true
 */
async function isAuthorized(
    db: any,
    telegramUserId: string,
    chat: TelegramChat,
): Promise<boolean> {
    const user: AuthorizedUserRecord | null = await db.run(
        SELECT.one
            .from('sap.support.agent.AuthorizedUser')
            .where({ telegramUserId: String(telegramUserId), active: true }),
    );
    if (user) return true;

    if (chat.type !== 'private') {
        const group: AuthorizedGroupRecord | null = await db.run(
            SELECT.one
                .from('sap.support.agent.AuthorizedGroup')
                .where({ telegramGroupId: String(chat.id), active: true }),
        );
        if (group) return true;
    }

    return false;
}

var activeBotConfigCache: BotConfig | null = null;

async function refreshActiveBotConfig() {
    const db = await cds.connect.to('db');
    const BotConfigDb = db.entities['BotConfig'];
    activeBotConfigCache = await db.run(SELECT.one(BotConfigDb).where({ active: true }));
}

async function getActiveBotConfig(): Promise<BotConfig> {
    if (activeBotConfigCache) {
        return activeBotConfigCache;
    } else {
        await refreshActiveBotConfig(); // Refresh the cache in the background
        if (activeBotConfigCache) {
            return activeBotConfigCache;
        }
        throw new Error('Active bot config not found');
    }
}


/**
 * Register the Telegram webhook route on the CAP Express app.
 * Call this from server.js after `app.use(cds.middlewares.compose(...))`.
 */
export function registerWebhook(app: Application): void {
    app.post('/telegram/webhook', async (req: Request, res: Response) => {
        // Acknowledge immediately so Telegram doesn't retry
        res.sendStatus(200);

        const activeBotConfig = await getActiveBotConfig();
        const secretToken = activeBotConfig.webhookSecret;
        if (secretToken) {
            const incoming = req.headers['x-telegram-bot-api-secret-token'];
            if (incoming !== secretToken) {
                log.warn('Rejected webhook request: invalid secret token');
                return;
            }
        }

        const update: TelegramUpdate = req.body;
        if (!update.message?.text) return;

        const { message } = update;
        const messageText = message.text!;
        const telegramUserId = String(message.from?.id ?? '');
        const telegramUsername = message.from?.username ?? message.from?.first_name;
        const chatId = message.chat.id;

        sendMessage(activeBotConfig.telegramToken as string, chatId, `Received your message: "${messageText}"`);

    });

    log.info('Telegram webhook registered at POST /telegram/webhook');
}
