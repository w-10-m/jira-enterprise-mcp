import {
  extractAcceptanceCriteria,
  isImageAttachment,
  summarizeAttachment,
} from "../jira-formatters.js";
import { jsonContent, mixedContent } from "../mcp-content.js";
import { optionalBoolean, optionalInteger, optionalString, requiredString } from "../validation.js";

const fullIssueFields = "*all";

export function createIssueTools({ jira, defaultProject }) {
  return [
    {
      definition: {
        name: "jira_get_issue",
        description: "Fetch a Jira issue by key, including common fields and rendered metadata.",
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
        const result = await jira.request(
          `/rest/api/2/issue/${issueKey}?fields=${encodeURIComponent(fullIssueFields)}&expand=names`
        );
        return jsonContent({
          issue: result,
          acceptanceCriteria: extractAcceptanceCriteria(result),
        });
      },
    },
    {
      definition: {
        name: "jira_get_issue_with_images",
        description:
          "Fetch a Jira issue with attachment metadata and include screenshot/image attachments as MCP image content.",
        inputSchema: {
          type: "object",
          properties: {
            issueKey: {
              type: "string",
              description: "Jira issue key, for example ABC-123",
            },
            includeImageData: {
              type: "boolean",
              description:
                "When true, download image attachments and return them as MCP image content. Defaults to true.",
            },
            maxImages: {
              type: "integer",
              description: "Maximum number of image attachments to include. Defaults to 5, max 10.",
              minimum: 1,
              maximum: 10,
            },
          },
          required: ["issueKey"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const issueKey = encodeURIComponent(requiredString(args.issueKey, "issueKey"));
        const includeImageData = optionalBoolean(args.includeImageData, true);
        const maxImages = optionalInteger(args.maxImages, 5, 1, 10);
        const result = await jira.request(
          `/rest/api/2/issue/${issueKey}?fields=${encodeURIComponent(fullIssueFields)}&expand=names`
        );

        const attachments = Array.isArray(result?.fields?.attachment)
          ? result.fields.attachment
          : [];
        const imageAttachments = attachments.filter(isImageAttachment).slice(0, maxImages);

        const imageContent = includeImageData
          ? await Promise.all(
              imageAttachments.map(async (attachment) => {
                const data = await jira.binaryRequest(attachment.content);
                return {
                  type: "image",
                  mimeType: attachment.mimeType || "image/png",
                  data: data.toString("base64"),
                };
              })
            )
          : [];

        return mixedContent(
          {
            issue: result,
            acceptanceCriteria: extractAcceptanceCriteria(result),
            attachments: {
              total: attachments.length,
              imagesFound: imageAttachments.length,
              includeImageData,
              items: attachments.map(summarizeAttachment),
            },
          },
          imageContent
        );
      },
    },
    {
      definition: {
        name: "jira_update_issue",
        description: "Update selected common fields on an existing Jira issue.",
        inputSchema: {
          type: "object",
          properties: {
            issueKey: {
              type: "string",
              description: "Jira issue key, for example ABC-123",
            },
            summary: {
              type: "string",
              description: "Updated issue summary",
            },
            description: {
              type: "string",
              description: "Updated issue description",
            },
            priorityName: {
              type: "string",
              description: "Priority name, for example High",
            },
            assigneeName: {
              type: "string",
              description: "Assignee username or account identifier supported by the tenant",
            },
          },
          required: ["issueKey"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const issueKeyRaw = requiredString(args.issueKey, "issueKey");
        const issueKey = encodeURIComponent(issueKeyRaw);
        const summary = optionalString(args.summary);
        const description = optionalString(args.description);
        const priorityName = optionalString(args.priorityName);
        const assigneeName = optionalString(args.assigneeName);

        const fields = {
          ...(summary ? { summary } : {}),
          ...(description ? { description } : {}),
          ...(priorityName ? { priority: { name: priorityName } } : {}),
          ...(assigneeName ? { assignee: { name: assigneeName } } : {}),
        };

        if (Object.keys(fields).length === 0) {
          throw new Error("No updatable fields provided");
        }

        await jira.request(`/rest/api/2/issue/${issueKey}`, {
          method: "PUT",
          body: JSON.stringify({ fields }),
        });

        return jsonContent({
          issueKey: issueKeyRaw,
          updated: true,
          fields: Object.keys(fields),
        });
      },
    },
    {
      definition: {
        name: "jira_get_create_meta",
        description:
          "Inspect issue creation metadata for a project, optionally filtered to a specific issue type. Falls back to project issue types and statuses when this Jira tenant does not expose createmeta.",
        inputSchema: {
          type: "object",
          properties: {
            projectKey: {
              type: "string",
              description: "Project key. Falls back to JIRA_DEFAULT_PROJECT if omitted.",
            },
            issueTypeName: {
              type: "string",
              description: "Optional issue type name, for example Task, Story, or Bug.",
            },
          },
          additionalProperties: false,
        },
      },
      handler: async (args) => getCreateMeta({ args, jira, defaultProject }),
    },
    {
      definition: {
        name: "jira_search",
        description: "Run a JQL search in Jira.",
        inputSchema: {
          type: "object",
          properties: {
            jql: {
              type: "string",
              description: "JQL query string",
            },
            maxResults: {
              type: "integer",
              description: "Maximum number of issues to return. Default is 10.",
              minimum: 1,
              maximum: 50,
            },
          },
          required: ["jql"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const jql = requiredString(args.jql, "jql");
        const maxResults = optionalInteger(args.maxResults, 10, 1, 50);
        const params = new URLSearchParams({
          jql,
          maxResults: String(maxResults),
          fields: "summary,status,assignee,issuetype,project,priority,updated",
        });
        const result = await jira.request(`/rest/api/2/search?${params.toString()}`);
        return jsonContent(result);
      },
    },
    {
      definition: {
        name: "jira_create_issue",
        description: "Create a Jira issue in the given project.",
        inputSchema: {
          type: "object",
          properties: {
            projectKey: {
              type: "string",
              description: "Project key. Falls back to JIRA_DEFAULT_PROJECT if omitted.",
            },
            issueType: {
              type: "string",
              description: "Issue type name, for example Task, Story, or Bug.",
            },
            summary: {
              type: "string",
              description: "Short issue summary",
            },
            description: {
              type: "string",
              description: "Issue description",
            },
          },
          required: ["issueType", "summary"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const projectKey = optionalString(args.projectKey) || defaultProject || "";
        if (!projectKey) {
          throw new Error("Missing projectKey and JIRA_DEFAULT_PROJECT is not set");
        }

        const issueType = requiredString(args.issueType, "issueType");
        const summary = requiredString(args.summary, "summary");
        const description = typeof args.description === "string" ? args.description.trim() : "";

        const result = await jira.request("/rest/api/2/issue", {
          method: "POST",
          body: JSON.stringify({
            fields: {
              project: { key: projectKey },
              issuetype: { name: issueType },
              summary,
              ...(description ? { description } : {}),
            },
          }),
        });
        return jsonContent(result);
      },
    },
  ];
}

async function getCreateMeta({ args, jira, defaultProject }) {
  const projectKey = optionalString(args.projectKey) || defaultProject || "";
  const issueTypeName = optionalString(args.issueTypeName);
  if (!projectKey) {
    throw new Error("Missing projectKey and JIRA_DEFAULT_PROJECT is not set");
  }

  const params = new URLSearchParams({
    expand: "projects.issuetypes.fields",
  });

  params.set("projectKeys", projectKey);

  if (issueTypeName) {
    params.set("issuetypeNames", issueTypeName);
  }

  const createMeta = await jira.requestRaw(`/rest/api/2/issue/createmeta?${params.toString()}`);
  if (createMeta.ok) {
    return jsonContent({
      mode: "createmeta",
      projectKey,
      issueTypeName,
      data: createMeta.data,
    });
  }

  const shouldFallback =
    createMeta.status === 404 &&
    createMeta.data &&
    typeof createMeta.data === "object" &&
    Array.isArray(createMeta.data.errorMessages) &&
    createMeta.data.errorMessages.includes("Issue Does Not Exist");

  if (!shouldFallback) {
    throw new Error(
      `Jira request failed (${createMeta.status}): ${JSON.stringify(createMeta.data, null, 2)}`
    );
  }

  const project = await jira.request(`/rest/api/2/project/${encodeURIComponent(projectKey)}`);
  const statuses = await jira.request(
    `/rest/api/2/project/${encodeURIComponent(projectKey)}/statuses`
  );

  const filteredStatuses = Array.isArray(statuses)
    ? statuses
        .filter((entry) => !issueTypeName || entry.name === issueTypeName)
        .map((entry) => ({
          id: entry.id,
          name: entry.name,
          subtask: entry.subtask,
          statuses: Array.isArray(entry.statuses)
            ? entry.statuses.map((status) => status.name)
            : [],
        }))
    : statuses;

  return jsonContent({
    mode: "fallback",
    message:
      "The Jira createmeta endpoint is not available on this tenant. Returning project issue types and workflow statuses instead.",
    project: {
      id: project.id,
      key: project.key,
      name: project.name,
      issueTypes: Array.isArray(project.issueTypes)
        ? project.issueTypes
            .filter((entry) => !issueTypeName || entry.name === issueTypeName)
            .map((entry) => ({
              id: entry.id,
              name: entry.name,
              subtask: entry.subtask,
            }))
        : [],
    },
    statuses: filteredStatuses,
  });
}
