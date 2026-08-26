import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Hoist mock state ──────────────────────────────────────────────────────────
const { mockDbRun, mockLlmInvoke, mockAgentInvoke, mockLoadMcpTools, mockLoadHistory } =
  vi.hoisted(() => ({
    mockDbRun: vi.fn(),
    mockLlmInvoke: vi.fn(),
    mockAgentInvoke: vi.fn(),
    mockLoadMcpTools: vi.fn(),
    mockLoadHistory: vi.fn(),
  }));

vi.mock('@sap/cds', () => ({
  default: {
    connect: {
      to: vi.fn().mockResolvedValue({ run: mockDbRun }),
    },
    log: vi.fn().mockReturnValue({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  },
}));

vi.mock('@langchain/ollama', () => ({
  ChatOllama: vi.fn().mockImplementation(function (this: any) {
    this.invoke = mockLlmInvoke;
  }),
}));

vi.mock('@langchain/langgraph/prebuilt', () => ({
  createReactAgent: vi.fn().mockReturnValue({ invoke: mockAgentInvoke }),
}));

vi.mock('../../../srv/bot/mcp-client.js', () => ({
  loadMcpTools: mockLoadMcpTools,
}));

vi.mock('../../../srv/bot/memory.js', () => ({
  loadHistory: mockLoadHistory,
}));

// ── CDS globals ────────────────────────────────────────────────────────────────
const chainable: any = new Proxy({}, { get: () => (..._: any[]) => chainable });
(globalThis as any).SELECT = {
  one: { from: vi.fn().mockReturnValue(chainable) },
  from: vi.fn().mockReturnValue(chainable),
};
(globalThis as any).INSERT = { into: vi.fn().mockReturnValue({ entries: vi.fn() }) };
(globalThis as any).UPDATE = vi.fn().mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn() }) });

import { runAgent } from '../../../srv/bot/agent.js';

const activeConfig = {
  ID: 'cfg-1',
  ollamaBaseUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  systemPrompt: 'You are a helpful assistant.',
  maxContextMessages: 20,
};

describe('runAgent', () => {
  beforeEach(() => {
    mockDbRun.mockReset().mockResolvedValue(null);
    mockLlmInvoke.mockReset();
    mockAgentInvoke.mockReset();
    mockLoadMcpTools.mockReset().mockResolvedValue([]);
    mockLoadHistory.mockReset().mockResolvedValue([]);
  });

  it('returns a "not configured" message when no active BotConfig exists', async () => {
    mockDbRun.mockResolvedValue(null);

    const reply = await runAgent('user-1', 'thread-1', 'Hello');

    expect(reply).toContain('not configured');
    expect(mockLlmInvoke).not.toHaveBeenCalled();
    expect(mockAgentInvoke).not.toHaveBeenCalled();
  });

  it('uses plain LLM chat when no MCP tools are available', async () => {
    mockDbRun.mockResolvedValue(activeConfig);
    mockLoadMcpTools.mockResolvedValue([]);
    mockLlmInvoke.mockResolvedValue({ content: 'Hello from the LLM!' });

    const reply = await runAgent('user-1', 'thread-1', 'Hi there');

    expect(mockLlmInvoke).toHaveBeenCalledOnce();
    expect(mockAgentInvoke).not.toHaveBeenCalled();
    expect(reply).toBe('Hello from the LLM!');
  });

  it('uses the ReAct agent when MCP tools are available', async () => {
    const fakeTool = { name: 'reset-password' };
    mockDbRun.mockResolvedValue(activeConfig);
    mockLoadMcpTools.mockResolvedValue([fakeTool]);
    mockAgentInvoke.mockResolvedValue({
      messages: [{ content: 'Password has been reset.' }],
    });

    const reply = await runAgent('user-1', 'thread-1', 'Reset my password');

    expect(mockAgentInvoke).toHaveBeenCalledOnce();
    expect(mockLlmInvoke).not.toHaveBeenCalled();
    expect(reply).toBe('Password has been reset.');
  });

  it('returns last message content from agent response', async () => {
    mockDbRun.mockResolvedValue(activeConfig);
    mockLoadMcpTools.mockResolvedValue([{ name: 'tool' }]);
    mockAgentInvoke.mockResolvedValue({
      messages: [
        { content: 'First message' },
        { content: 'Second message' },
        { content: 'Final answer' },
      ],
    });

    const reply = await runAgent('user-1', 'thread-1', 'Do something');

    expect(reply).toBe('Final answer');
  });

  it('returns fallback message when agent response has no messages', async () => {
    mockDbRun.mockResolvedValue(activeConfig);
    mockLoadMcpTools.mockResolvedValue([{ name: 'tool' }]);
    mockAgentInvoke.mockResolvedValue({ messages: [] });

    const reply = await runAgent('user-1', 'thread-1', 'Do something');

    expect(reply).toContain('unable to process');
  });

  it('returns an error message when the agent throws', async () => {
    mockDbRun.mockResolvedValue(activeConfig);
    mockLoadMcpTools.mockResolvedValue([{ name: 'tool' }]);
    mockAgentInvoke.mockRejectedValue(new Error('LLM timeout'));

    const reply = await runAgent('user-1', 'thread-1', 'Do something');

    expect(reply).toContain('error');
  });

  it('uses the DEFAULT_SYSTEM_PROMPT when config.systemPrompt is empty', async () => {
    const configNoPrompt = { ...activeConfig, systemPrompt: '   ' };
    mockDbRun.mockResolvedValue(configNoPrompt);
    mockLoadMcpTools.mockResolvedValue([]);
    mockLlmInvoke.mockResolvedValue({ content: 'ok' });

    await runAgent('user-1', 'thread-1', 'Hi');

    // The SystemMessage content should contain the default prompt keywords
    const invokeArgs = mockLlmInvoke.mock.calls[0][0];
    const systemMsg = invokeArgs[0];
    expect(String(systemMsg.content)).toContain('IT support');
  });

  it('includes conversation history in the messages sent to the LLM', async () => {
    const { HumanMessage } = await import('@langchain/core/messages');
    const historyMsg = new HumanMessage('Previous question');
    mockDbRun.mockResolvedValue(activeConfig);
    mockLoadMcpTools.mockResolvedValue([]);
    mockLoadHistory.mockResolvedValue([historyMsg]);
    mockLlmInvoke.mockResolvedValue({ content: 'ok' });

    await runAgent('user-1', 'thread-1', 'New question');

    const invokeArgs = mockLlmInvoke.mock.calls[0][0];
    // Should have: SystemMessage, history message, HumanMessage
    expect(invokeArgs.length).toBe(3);
    expect(invokeArgs[1].content).toBe('Previous question');
  });

  it('continues without MCP tools when loadMcpTools throws', async () => {
    mockDbRun.mockResolvedValue(activeConfig);
    mockLoadMcpTools.mockRejectedValue(new Error('MCP unavailable'));
    mockLlmInvoke.mockResolvedValue({ content: 'Fallback plain reply' });

    const reply = await runAgent('user-1', 'thread-1', 'Help me');

    // Should fall back to plain chat (no tools)
    expect(mockLlmInvoke).toHaveBeenCalledOnce();
    expect(reply).toBe('Fallback plain reply');
  });
});
