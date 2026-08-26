/**
 * Custom CAP server bootstrap.
 * Wires in the API key middleware and registers the Telegram webhook route.
 *
 * The `bootstrap` event fires after Express is created but before CAP
 * services are mounted, so middleware registered here applies to all routes.
 */
import cds from '@sap/cds';
import { registerWebhook } from './bot/webhook.js';
import express from 'express';

cds.on('bootstrap', (app: express.Application) => {
    // Parse JSON bodies (needed for Telegram webhook payload)
    app.use(express.json());

    // Telegram webhook endpoint
    registerWebhook(app);
});

export default cds.server;
