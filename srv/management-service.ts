import { BotConfig } from '#cds-models/id/apnv/sap/bot';
import cds from '@sap/cds';
import type { Request, Service } from '@sap/cds';

const log = cds.log('management-service');

var activeBotConfigCache: BotConfig | null = null;

export async function refreshActiveBotConfig() {
    const db = await cds.connect.to('db');
    const BotConfigDb = db.entities['BotConfig'];
    activeBotConfigCache = await db.run(SELECT.one(BotConfigDb).where({ active: true }));
}

export async function getActiveBotConfig(): Promise<BotConfig> {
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


export default class ManagementService extends cds.ApplicationService {

    private db: cds.DatabaseService | null = null;

    async init() {

        const { BotConfig, McpServer, ConversationThread, ConversationMessage } = this.entities;

        // db entities bypass the service layer (draft handling, projections, etc.)
        this.db = await cds.connect.to('db');
        const BotConfigDb = this.db.entities['BotConfig'];

        // ─── BotConfig: update secrets ────────────────────────────────────────────
        this.on('updateBotSecrets', async (req: Request) => {
            const { configId, telegramToken, webhookSecret } = req.data as {
                configId: string;
                telegramToken: string;
                webhookSecret: string;
            };

            log.info(`Updating bot secrets for configId: ${configId}, telegramToken: ${telegramToken}, webhookSecret: ${webhookSecret}`);

            if (!configId) {
                log.info(`No configId provided, creating a new bot config.`);

                // insert a new record if configId is not provided
                await this.db?.run(INSERT.into(BotConfigDb).entries({
                    telegramToken: telegramToken,
                    webhookSecret: webhookSecret ?? null,
                    active: true,
                }));
                return req.reply('Secrets created.');
            }
            else {
                log.info(`Updating existing bot config with configId: ${configId}.`);
                await this.db?.run(UPDATE(BotConfigDb, configId).set({
                    telegramToken: telegramToken,
                    webhookSecret: webhookSecret ?? null,
                }));
                return req.reply('Secrets updated.');
            }
        });

        this.on('getWebhookStatus', async (req: Request) => req.reply(this.getWebhookStatus(req.data.baseUrl)));

        this.on('syncWebhook', async (req: Request) => req.reply(this.syncWebhook(req.data.baseUrl)));

        await super.init();
    }

    async getWebhookStatus(baseUrl: string) {
        // get telegram webhook status and URL from the bot configuration
        const activeBotConfig = await getActiveBotConfig();

        const token = activeBotConfig.telegramToken;
        const url = `https://api.telegram.org/bot${token}/getWebhookInfo`;
        const res = await fetch(url);

        if (!res.ok) {
            const err = await res.text();
            log.error(`Telegram getWebhookInfo failed: ${res.status} ${err}`);
        }
        const data = await res.json();

        const currentUrl = data.result?.url || '';
        const configUrl = baseUrl + '/telegram/webhook';
        const isActive = currentUrl === configUrl

        // Implement the logic to get the webhook status
        return {
            status: isActive,
            webhook: currentUrl
        };
    }

    async syncWebhook(baseUrl: string) {
        // set telegram webhook to the provided hostname
        const activeBotConfig = await getActiveBotConfig();
        const token = activeBotConfig.telegramToken;
        const url = `https://api.telegram.org/bot${token}/setWebhook`;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                url: `${baseUrl}/telegram/webhook`,
                secret_token: activeBotConfig.webhookSecret || undefined
            })
        });
        if (!res.ok) {
            const err = await res.text();
            throw new Error(`Telegram setWebhook failed: ${res.status} ${err}`);
        }

        // Implement the logic to sync the bot configuration
        log.info(`Syncing bot config to baseUrl: ${baseUrl}`);
        // Example implementation
        return { success: true };
    }
}
