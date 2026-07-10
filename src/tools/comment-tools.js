import { summarizeComment } from "../jira-formatters.js";
import { jsonContent } from "../mcp-content.js";
import { requiredString } from "../validation.js";

export function createCommentTools({ jira }) {
  return [
    {
      definition: {
        name: "jira_list_issue_comments",
        description: "List comments for a Jira issue in a simplified shape.",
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
        const issueKey = encodeURIComponent(requiredString(args.issueKey, "issueKey"));
        const result = await jira.request(`/rest/api/2/issue/${issueKey}/comment`);
        const comments = Array.isArray(result?.comments)
          ? result.comments.map(summarizeComment)
          : [];
        return jsonContent({
          issueKey: decodeURIComponent(issueKey),
          total: result?.total ?? comments.length,
          comments,
        });
      },
    },
    {
      definition: {
        name: "jira_add_comment",
        description: "Add a comment to an existing Jira issue.",
        inputSchema: {
          type: "object",
          properties: {
            issueKey: {
              type: "string",
              description: "Jira issue key, for example ABC-123",
            },
            comment: {
              type: "string",
              description: "Comment body",
            },
          },
          required: ["issueKey", "comment"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const issueKey = encodeURIComponent(requiredString(args.issueKey, "issueKey"));
        const comment = requiredString(args.comment, "comment");
        const result = await jira.request(`/rest/api/2/issue/${issueKey}/comment`, {
          method: "POST",
          body: JSON.stringify({ body: comment }),
        });
        return jsonContent(result);
      },
    },
  ];
}
