import { ChatOllama } from '@langchain/ollama';
import { createAgent, ReactAgent } from 'langchain';
import { HumanMessage, SystemMessage, BaseMessage } from '@langchain/core/messages';
import type { DynamicTool } from '@langchain/core/tools';
import cds from '@sap/cds';
import { loadMcpTools } from './mcp-client.js';
import { loadHistory } from './memory.js';
import { getActiveBotConfig } from '../management-service.js';

const log = cds.log('bot-agent');

const DEFAULT_SYSTEM_PROMPT = `You are a helpful IT support assistant for this organization.
You can help users with:
- Resetting their account password
- Unlocking their account

Always ask for the user's employee ID or email before performing any action.
Be concise and professional. If you cannot help with something, say so clearly.`;

/**
 * Build and run the LangChain ReAct agent for a single Telegram message.
 *
 * @param telegramUserId - Used to load conversation history
 * @param threadId       - DB thread ID for the user
 * @param userMessage    - The incoming message text
 */
export async function runAgent(
    telegramUserId: string,
    threadId: string,
    userMessage: string,
): Promise<string> {
    const config = await getActiveBotConfig();

    if (!config) {
        return 'The bot is not configured yet. Please contact an administrator.';
    }

    // Load MCP tools (reset-password, unlock-user)
    let tools: DynamicTool[] = [];
    try {
        tools = await loadMcpTools();
    } catch (err: any) {
        log.warn('Could not load MCP tools:', err.message);
    }

    const llm = new ChatOllama({
        baseUrl: config.ollamaBaseUrl as string,
        model: config.ollamaModel as string,
        temperature: 0.1,
    });

    // Load conversation history
    const history: BaseMessage[] = await loadHistory(
        threadId,
        config.maxContextMessages as number,
    );

    const systemPrompt = config.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;

    // Build message list with history prepended
    const messages: BaseMessage[] = [
        new SystemMessage(systemPrompt),
        ...history,
        new HumanMessage(userMessage),
    ];

    if (tools.length === 0) {
        // No tools: plain chat
        const response = await llm.invoke(messages);
        return String(response.content);
    }

    // With tools: use LangGraph ReAct agent (supports bindTools / tool calling)
    const agent = createAgent({ tools, model: llm });

    try {
        const result = await agent.invoke({ messages });
        const lastMsg = result.messages?.[result.messages.length - 1];
        return String(lastMsg?.content ?? 'I was unable to process your request.');
    } catch (err: any) {
        log.error('Agent execution error:', err);
        return 'Sorry, I encountered an error while processing your request. Please try again.';
    }
}

export async function runAgentStateless(
    systemPrompt: string,
    agent: ReactAgent,
    history: BaseMessage[],
    userMessage: string
): Promise<string> {

    // Build message list with history prepended
    const messages: BaseMessage[] = [
        new SystemMessage(systemPrompt),
        ...history,
        new HumanMessage(userMessage),
    ];

    try {
        const result = await agent.invoke({ messages });
        log.debug('Agent result:', result);
        const lastMsg = result.messages?.[result.messages.length - 1];
        return String(lastMsg?.content ?? 'I was unable to process your request.');
    } catch (err: any) {
        log.error('Agent execution error:', err);
        return 'Sorry, I encountered an error while processing your request. Please try again.';
    }

}