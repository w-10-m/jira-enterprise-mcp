import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const EXPECTED_TOOL_NAMES = [
  "jira_add_attachment",
  "jira_add_comment",
  "jira_add_comment_with_attachment",
  "jira_add_worklog",
  "jira_create_issue",
  "jira_get_attachment",
  "jira_get_create_meta",
  "jira_get_issue",
  "jira_get_issue_links",
  "jira_get_issue_with_images",
  "jira_get_worklog",
  "jira_list_issue_comments",
  "jira_list_projects",
  "jira_search",
  "jira_test_connection",
  "jira_transition_issue",
  "jira_update_issue",
];

test("MCP server responds over stdio and can call Jira-backed tools", async () => {
  const fakeJira = await startFakeJira();
  const client = new Client(
    {
      name: "jira-enterprise-mcp-smoke-test",
      version: "1.0.0",
    },
    {
      capabilities: {},
    }
  );

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["src/index.js"],
    cwd: process.cwd(),
    stderr: "pipe",
    env: {
      JIRA_BASE_URL: fakeJira.baseUrl,
      JIRA_PAT: "test-token",
      JIRA_DEFAULT_PROJECT: "ABC",
      JIRA_REQUEST_TIMEOUT_MS: "5000",
      JIRA_MAX_ATTACHMENT_BYTES: "1048576",
    },
  });

  let stderr = "";
  transport.stderr?.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await client.connect(transport);
    await client.ping();

    const tools = await client.listTools();
    assert.deepEqual(
      tools.tools.map((tool) => tool.name).sort(),
      EXPECTED_TOOL_NAMES
    );

    const myself = await client.callTool({
      name: "jira_test_connection",
      arguments: {},
    });
    assert.deepEqual(parseTextContent(myself), {
      name: "Smoke Test User",
      emailAddress: "smoke@example.com",
    });

    const projects = await client.callTool({
      name: "jira_list_projects",
      arguments: {},
    });
    assert.deepEqual(parseTextContent(projects), [
      {
        key: "ABC",
        name: "Smoke Test Project",
      },
    ]);
  } catch (error) {
    error.message = `${error.message}\nServer stderr:\n${stderr}`;
    throw error;
  } finally {
    await client.close();
    await fakeJira.close();
  }
});

async function startFakeJira() {
  const server = createHttpServer((request, response) => {
    if (request.headers.authorization !== "Bearer test-token") {
      sendJson(response, 401, {
        errorMessages: ["Unauthorized"],
      });
      return;
    }

    switch (request.url) {
      case "/rest/api/2/myself":
        sendJson(response, 200, {
          name: "Smoke Test User",
          emailAddress: "smoke@example.com",
        });
        return;
      case "/rest/api/2/project":
        sendJson(response, 200, [
          {
            key: "ABC",
            name: "Smoke Test Project",
          },
        ]);
        return;
      default:
        sendJson(response, 404, {
          errorMessages: [`Unexpected fake Jira path: ${request.url}`],
        });
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      }),
  };
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json",
  });
  response.end(JSON.stringify(payload));
}

function parseTextContent(result) {
  assert.equal(result.content.length, 1);
  assert.equal(result.content[0].type, "text");
  return JSON.parse(result.content[0].text);
}
