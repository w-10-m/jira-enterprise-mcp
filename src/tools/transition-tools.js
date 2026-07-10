import { summarizeTransition } from "../jira-formatters.js";
import { jsonContent } from "../mcp-content.js";
import { optionalString, requiredString } from "../validation.js";

export function createTransitionTools({ jira }) {
  return [
    {
      definition: {
        name: "jira_transition_issue",
        description: "List available transitions for an issue or perform a transition by id.",
        inputSchema: {
          type: "object",
          properties: {
            issueKey: {
              type: "string",
              description: "Jira issue key, for example ABC-123",
            },
            transitionId: {
              type: "string",
              description: "Transition id to execute. If omitted, the tool lists available transitions.",
            },
            comment: {
              type: "string",
              description: "Optional comment to add while transitioning the issue.",
            },
          },
          required: ["issueKey"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const issueKeyRaw = requiredString(args.issueKey, "issueKey");
        const issueKey = encodeURIComponent(issueKeyRaw);
        const transitionId = optionalString(args.transitionId);
        const comment = optionalString(args.comment);

        if (!transitionId) {
          const result = await jira.request(`/rest/api/2/issue/${issueKey}/transitions`);
          const transitions = Array.isArray(result?.transitions)
            ? result.transitions.map(summarizeTransition)
            : [];
          return jsonContent({
            issueKey: issueKeyRaw,
            transitions,
          });
        }

        await jira.request(`/rest/api/2/issue/${issueKey}/transitions`, {
          method: "POST",
          body: JSON.stringify({
            transition: { id: transitionId },
            ...(comment
              ? {
                  update: {
                    comment: [{ add: { body: comment } }],
                  },
                }
              : {}),
          }),
        });

        return jsonContent({
          issueKey: issueKeyRaw,
          transitioned: true,
          transitionId,
          ...(comment ? { commentAdded: true } : {}),
        });
      },
    },
  ];
}
