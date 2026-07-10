import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { readConfig } from "./config.js";
import { createJiraClient } from "./jira-client.js";
import { createToolRegistry } from "./tools/registry.js";

export function createServer(config = readConfig()) {
  const jira = createJiraClient(config);
  const tools = createToolRegistry({
    jira,
    defaultProject: config.defaultProject,
  });

  const server = new Server(
    {
      name: "jira-enterprise-mcp",
      version: "0.1.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.definitions,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    return tools.handle(name, args);
  });

  return server;
}
