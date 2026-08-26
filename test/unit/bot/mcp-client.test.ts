import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Hoist mock state ─────────────────────────────────────────────────────────
const { mockDbRun, mockListTools, mockCallTool, mockConnect, MockTransport } = vi.hoisted(() => ({
  mockDbRun: vi.fn(),
  mockListTools: vi.fn(),
  mockCallTool: vi.fn(),
  mockConnect: vi.fn(),
  MockTransport: vi.fn().mockImplementation(function (this: any, url: any, opts: any) {
    this.url = url;
    this.opts = opts;
  }),
}));

vi.mock('@sap/cds', () => ({
  default: {
    connect: {
      to: vi.fn().mockResolvedValue({ run: mockDbRun }),
    },
    log: vi.fn().mockReturnValue({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  },
}));

vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: vi.fn().mockImplementation(function (this: any) {
    this.connect = mockConnect;
    this.listTools = mockListTools;
    this.callTool = mockCallTool;
  }),
}));

vi.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', () => ({
  StreamableHTTPClientTransport: MockTransport,
}));

// ── CDS globals ───────────────────────────────────────────────────────────────
const chainable: any = new Proxy({}, { get: () => (..._: any[]) => chainable });

(globalThis as any).SELECT = {
  one: { from: vi.fn().mockReturnValue(chainable) },
  from: vi.fn().mockReturnValue(chainable),
};
(globalThis as any).INSERT = { into: vi.fn().mockReturnValue({ entries: vi.fn() }) };
(globalThis as any).UPDATE = vi.fn().mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn() }) });

import { loadMcpTools } from '../../../srv/bot/mcp-client.js';

const activeServer = {
  ID: 'srv-1',
  name: 'test-server',
  baseUrl: 'http://localhost:3000',
  ssePath: '/mcp',
  messagePath: '/message',
  apiKey: undefined,
  active: true,
};

describe('loadMcpTools', () => {
  beforeEach(() => {
    // Reset implementations and call history for each test
    mockDbRun.mockReset().mockResolvedValue([]);
    mockConnect.mockReset().mockResolvedValue(undefined);
    mockListTools.mockReset().mockResolvedValue({ tools: [] });
    mockCallTool.mockReset().mockResolvedValue({ content: [] });
  });

  it('returns empty array when no active servers exist', async () => {
    mockDbRun.mockResolvedValue([]);

    const tools = await loadMcpTools();

    expect(tools).toEqual([]);
  });

  it('returns a DynamicTool for each tool reported by the MCP server', async () => {
    mockDbRun.mockResolvedValue([activeServer]);
    mockListTools.mockResolvedValue({
      tools: [
        { name: 'reset-password', description: 'Resets user password' },
        { name: 'unlock-user', description: 'Unlocks a locked account' },
      ],
    });

    const tools = await loadMcpTools();

    expect(tools).toHaveLength(2);
    expect(tools[0].name).toBe('reset-password');
    expect(tools[0].description).toBe('Resets user password');
    expect(tools[1].name).toBe('unlock-user');
  });

  it('uses tool name as description when description is absent', async () => {
    mockDbRun.mockResolvedValue([activeServer]);
    mockListTools.mockResolvedValue({
      tools: [{ name: 'some-tool', description: undefined }],
    });

    const tools = await loadMcpTools();

    expect(tools[0].description).toBe('some-tool');
  });

  it('gracefully skips a server that fails to connect and continues with others', async () => {
    const failingServer = { ...activeServer, ID: 'srv-fail', name: 'broken-server' };
    const workingServer = { ...activeServer, ID: 'srv-ok', name: 'good-server' };
    mockDbRun.mockResolvedValue([failingServer, workingServer]);

    // First connect call throws; second succeeds
    mockConnect
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(undefined);

    mockListTools.mockResolvedValue({
      tools: [{ name: 'working-tool', description: 'Works fine' }],
    });

    const tools = await loadMcpTools();

    expect(tools).toHaveLength(1);
    expect(tools[0].name).toBe('working-tool');
  });

  it('DynamicTool.func parses valid JSON input and calls the MCP tool', async () => {
    mockDbRun.mockResolvedValue([activeServer]);
    mockListTools.mockResolvedValue({
      tools: [{ name: 'reset-password', description: 'Reset password' }],
    });
    mockCallTool.mockResolvedValue({
      content: [{ type: 'text', text: 'Password reset successfully' }],
    });

    const tools = await loadMcpTools();
    const result = await tools[0].func(JSON.stringify({ employeeId: 'emp-123' }));

    expect(mockCallTool).toHaveBeenCalledWith({
      name: 'reset-password',
      arguments: { employeeId: 'emp-123' },
    });
    expect(result).toBe('Password reset successfully');
  });

  it('DynamicTool.func wraps plain string input in { input } when JSON parse fails', async () => {
    mockDbRun.mockResolvedValue([activeServer]);
    mockListTools.mockResolvedValue({
      tools: [{ name: 'reset-password', description: 'Reset' }],
    });
    mockCallTool.mockResolvedValue({
      content: [{ type: 'text', text: 'done' }],
    });

    const tools = await loadMcpTools();
    await tools[0].func('not-valid-json');

    expect(mockCallTool).toHaveBeenCalledWith({
      name: 'reset-password',
      arguments: { input: 'not-valid-json' },
    });
  });

  it('DynamicTool.func concatenates multiple text content items with newlines', async () => {
    mockDbRun.mockResolvedValue([activeServer]);
    mockListTools.mockResolvedValue({
      tools: [{ name: 'info', description: 'Get info' }],
    });
    mockCallTool.mockResolvedValue({
      content: [
        { type: 'text', text: 'Line 1' },
        { type: 'image', text: 'ignored' },
        { type: 'text', text: 'Line 2' },
      ],
    });

    const tools = await loadMcpTools();
    const result = await tools[0].func('{}');

    expect(result).toBe('Line 1\nLine 2');
  });

  it('adds Authorization header when server has an API key', async () => {
    const serverWithKey = { ...activeServer, apiKey: 'my-secret-key' };
    mockDbRun.mockResolvedValue([serverWithKey]);
    MockTransport.mockClear();

    await loadMcpTools();

    expect(MockTransport).toHaveBeenCalled();
    const [_url, opts] = MockTransport.mock.calls[0];
    expect(opts.requestInit.headers['Authorization']).toMatch(/^Bearer /);
  });
});
