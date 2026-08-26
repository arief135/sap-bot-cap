import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { DynamicTool } from '@langchain/core/tools';
import cds from '@sap/cds';

export interface McpServerRecord {
  ID: string;
  name: string;
  baseUrl: string;
  ssePath: string;
  messagePath: string;
  apiKey?: string;
  active: boolean;
}

/**
 * Load all active MCP servers from the database, connect via HTTP/SSE,
 * and return each discovered tool as a LangChain DynamicTool.
 */
export async function loadMcpTools(): Promise<DynamicTool[]> {
  const db = await cds.connect.to('db');
  const servers: McpServerRecord[] = await db.run(
    SELECT.from('sap.support.agent.McpServer').where({ active: true }),
  );

  const tools: DynamicTool[] = [];

  for (const server of servers) {
    try {
      const serverTools = await connectAndGetTools(server);
      tools.push(...serverTools);
    } catch (err: any) {
      cds.log('mcp-client').warn(
        `Failed to connect to MCP server "${server.name}": ${err.message}`,
      );
    }
  }

  return tools;
}

async function connectAndGetTools(server: McpServerRecord): Promise<DynamicTool[]> {
  const mcpUrl = new URL(`${server.baseUrl}${server.ssePath ?? '/mcp'}`);

  const headers: Record<string, string> = {};
  if (server.apiKey) {
    headers['Authorization'] = `Bearer ${server.apiKey}`;
  }

  const transport = new StreamableHTTPClientTransport(mcpUrl, {
    requestInit: { headers },
  });

  const client = new Client(
    { name: 'sap-support-agent', version: '1.0.0' },
    { capabilities: {} },
  );

  await client.connect(transport);

  const { tools } = await client.listTools();

  return tools.map(
    (tool) =>
      new DynamicTool({
        name: tool.name,
        description: tool.description ?? tool.name,
        func: async (input: string) => {
          let parsedInput: Record<string, unknown>;
          try {
            parsedInput = JSON.parse(input);
          } catch {
            parsedInput = { input };
          }

          const result = await client.callTool({
            name: tool.name,
            arguments: parsedInput,
          });

          const content = result.content as Array<{ type: string; text?: string }>;
          return content
            .filter((c) => c.type === 'text')
            .map((c) => c.text ?? '')
            .join('\n');
        },
      }),
  );
}
