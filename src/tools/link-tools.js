import { summarizeIssueLink } from "../jira-formatters.js";
import { jsonContent } from "../mcp-content.js";
import { requiredString } from "../validation.js";

const linkedIssueFields = "summary,status,issuetype";

export function createLinkTools({ jira }) {
  return [
    {
      definition: {
        name: "jira_get_issue_links",
        description: "Fetch linked issues for a Jira issue in a simplified shape.",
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
        const result = await jira.request(
          `/rest/api/2/issue/${issueKey}?fields=${encodeURIComponent(`issuelinks,${linkedIssueFields}`)}`
        );
        const links = Array.isArray(result?.fields?.issuelinks)
          ? result.fields.issuelinks.map(summarizeIssueLink)
          : [];
        return jsonContent({
          issueKey: issueKeyRaw,
          total: links.length,
          links,
        });
      },
    },
  ];
}
