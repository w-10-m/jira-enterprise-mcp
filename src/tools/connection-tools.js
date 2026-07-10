import { jsonContent } from "../mcp-content.js";

export function createConnectionTools({ jira }) {
  return [
    {
      definition: {
        name: "jira_test_connection",
        description: "Verify that the Jira PAT works and return the current user profile.",
        inputSchema: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      },
      handler: async () => {
        const result = await jira.request("/rest/api/2/myself");
        return jsonContent(result);
      },
    },
    {
      definition: {
        name: "jira_list_projects",
        description:
          "List Jira projects visible to the PAT. Useful for validating access and choosing a default project.",
        inputSchema: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      },
      handler: async () => {
        const result = await jira.request("/rest/api/2/project");
        return jsonContent(result);
      },
    },
  ];
}
