import { summarizeWorklog } from "../jira-formatters.js";
import { jsonContent } from "../mcp-content.js";
import { optionalString, requiredString } from "../validation.js";

export function createWorklogTools({ jira }) {
  return [
    {
      definition: {
        name: "jira_get_worklog",
        description: "Fetch worklogs for a Jira issue.",
        inputSchema: {
          type: "object",
          properties: {
            issueKey: {
              type: "string",
              description: "Jira issue key, for example ABC-123",
            },
          },
          required: ["issueKey"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const issueKeyRaw = requiredString(args.issueKey, "issueKey");
        const issueKey = encodeURIComponent(issueKeyRaw);
        const result = await jira.request(`/rest/api/2/issue/${issueKey}/worklog`);
        const worklogs = Array.isArray(result?.worklogs)
          ? result.worklogs.map(summarizeWorklog)
          : [];
        return jsonContent({
          issueKey: issueKeyRaw,
          total: result?.total ?? worklogs.length,
          worklogs,
        });
      },
    },
    {
      definition: {
        name: "jira_add_worklog",
        description: "Add a worklog entry to a Jira issue.",
        inputSchema: {
          type: "object",
          properties: {
            issueKey: {
              type: "string",
              description: "Jira issue key, for example ABC-123",
            },
            timeSpent: {
              type: "string",
              description: "Time spent string, for example 1h 30m",
            },
            comment: {
              type: "string",
              description: "Optional worklog comment",
            },
            started: {
              type: "string",
              description:
                "Optional start timestamp in Jira format, for example 2026-04-09T09:00:00.000-0400",
            },
          },
          required: ["issueKey", "timeSpent"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const issueKeyRaw = requiredString(args.issueKey, "issueKey");
        const issueKey = encodeURIComponent(issueKeyRaw);
        const timeSpent = requiredString(args.timeSpent, "timeSpent");
        const comment = optionalString(args.comment);
        const started = optionalString(args.started);

        const result = await jira.request(`/rest/api/2/issue/${issueKey}/worklog`, {
          method: "POST",
          body: JSON.stringify({
            timeSpent,
            ...(comment ? { comment } : {}),
            ...(started ? { started } : {}),
          }),
        });

        return jsonContent(summarizeWorklog(result));
      },
    },
  ];
}
