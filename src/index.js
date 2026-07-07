import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const baseUrl = process.env.JIRA_BASE_URL?.replace(/\/+$/, "");
const pat = process.env.JIRA_PAT;
const defaultProject = process.env.JIRA_DEFAULT_PROJECT;

if (!baseUrl) {
  throw new Error("Missing JIRA_BASE_URL");
}

if (!pat) {
  throw new Error("Missing JIRA_PAT");
}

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

function json(value) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}

function mixedContent(textValue, extraContent = []) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(textValue, null, 2),
      },
      ...extraContent,
    ],
  };
}

function requiredString(value, fieldName) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing required string field: ${fieldName}`);
  }

  return value.trim();
}

function optionalString(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function optionalBoolean(value, defaultValue = false) {
  return typeof value === "boolean" ? value : defaultValue;
}

function optionalNumber(value, defaultValue, min, max) {
  if (!Number.isFinite(value)) {
    return defaultValue;
  }

  return Math.min(Math.max(value, min), max);
}

function decodeBase64(value, fieldName) {
  const input = requiredString(value, fieldName);

  try {
    return Buffer.from(input, "base64");
  } catch {
    throw new Error(`Invalid base64 in field: ${fieldName}`);
  }
}

function isImageAttachment(attachment) {
  const mimeType = typeof attachment?.mimeType === "string" ? attachment.mimeType : "";
  if (mimeType.startsWith("image/")) {
    return true;
  }

  const filename = typeof attachment?.filename === "string" ? attachment.filename.toLowerCase() : "";
  return [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].some((ext) =>
    filename.endsWith(ext)
  );
}

function summarizeAttachment(attachment) {
  return {
    id: attachment.id,
    filename: attachment.filename,
    mimeType: attachment.mimeType,
    size: attachment.size,
    created: attachment.created,
    author: attachment.author
      ? {
          name: attachment.author.displayName,
          emailAddress: attachment.author.emailAddress,
        }
      : null,
    contentUrl: attachment.content,
    thumbnailUrl: attachment.thumbnail,
  };
}

function summarizeAttachmentWithContent(attachment, data) {
  return {
    ...summarizeAttachment(attachment),
    contentEncoding: "base64",
    contentBase64: data.toString("base64"),
  };
}

function summarizeComment(comment) {
  return {
    id: comment.id,
    body: comment.body,
    created: comment.created,
    updated: comment.updated,
    author: comment.author
      ? {
          name: comment.author.displayName,
          emailAddress: comment.author.emailAddress,
        }
      : null,
    updateAuthor: comment.updateAuthor
      ? {
          name: comment.updateAuthor.displayName,
          emailAddress: comment.updateAuthor.emailAddress,
        }
      : null,
  };
}

function summarizeTransition(transition) {
  return {
    id: transition.id,
    name: transition.name,
    to: transition.to
      ? {
          id: transition.to.id,
          name: transition.to.name,
          statusCategory: transition.to.statusCategory?.name ?? null,
        }
      : null,
  };
}

function summarizeIssueLink(link) {
  return {
    id: link.id,
    type: link.type
      ? {
          id: link.type.id,
          name: link.type.name,
          inward: link.type.inward,
          outward: link.type.outward,
        }
      : null,
    inwardIssue: link.inwardIssue
      ? {
          id: link.inwardIssue.id,
          key: link.inwardIssue.key,
          fields: {
            summary: link.inwardIssue.fields?.summary ?? null,
            status: link.inwardIssue.fields?.status?.name ?? null,
            issuetype: link.inwardIssue.fields?.issuetype?.name ?? null,
          },
        }
      : null,
    outwardIssue: link.outwardIssue
      ? {
          id: link.outwardIssue.id,
          key: link.outwardIssue.key,
          fields: {
            summary: link.outwardIssue.fields?.summary ?? null,
            status: link.outwardIssue.fields?.status?.name ?? null,
            issuetype: link.outwardIssue.fields?.issuetype?.name ?? null,
          },
        }
      : null,
  };
}

function summarizeWorklog(worklog) {
  return {
    id: worklog.id,
    comment: worklog.comment,
    timeSpent: worklog.timeSpent,
    timeSpentSeconds: worklog.timeSpentSeconds,
    started: worklog.started,
    created: worklog.created,
    updated: worklog.updated,
    author: worklog.author
      ? {
          name: worklog.author.displayName,
          emailAddress: worklog.author.emailAddress,
        }
      : null,
    updateAuthor: worklog.updateAuthor
      ? {
          name: worklog.updateAuthor.displayName,
          emailAddress: worklog.updateAuthor.emailAddress,
        }
      : null,
  };
}

function extractAcceptanceCriteria(issue) {
  const fields = issue?.fields && typeof issue.fields === "object" ? issue.fields : {};
  const names = issue?.names && typeof issue.names === "object" ? issue.names : {};

  for (const [fieldKey, value] of Object.entries(fields)) {
    const displayName = typeof names[fieldKey] === "string" ? names[fieldKey] : fieldKey;
    const normalized = `${fieldKey} ${displayName}`.toLowerCase();
    if (!normalized.includes("acceptance criteria")) {
      continue;
    }

    if (typeof value === "string" && value.trim() !== "") {
      return {
        fieldKey,
        fieldName: displayName,
        value,
      };
    }

    if (Array.isArray(value) && value.length > 0) {
      return {
        fieldKey,
        fieldName: displayName,
        value,
      };
    }

    if (value && typeof value === "object") {
      return {
        fieldKey,
        fieldName: displayName,
        value,
      };
    }
  }

  return null;
}

function buildCommentWithAttachmentBody(comment, attachment, embedInline) {
  const parts = [];

  if (comment) {
    parts.push(comment);
  }

  parts.push(`Attachment: [^${attachment.filename}]`);

  if (attachment.contentUrl) {
    parts.push(`Attachment URL: ${attachment.contentUrl}`);
  }

  if (embedInline && isImageAttachment(attachment)) {
    parts.push(`Inline preview: !${attachment.filename}!`);
  }

  return parts.join("\n\n");
}

async function jiraRequest(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${pat}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers ?? {}),
    },
  });

  const text = await response.text();
  const data = text ? safeJsonParse(text) : null;

  if (!response.ok) {
    const errorBody =
      data && typeof data === "object" ? JSON.stringify(data, null, 2) : text;
    throw new Error(`Jira request failed (${response.status}): ${errorBody}`);
  }

  return data;
}

async function jiraRequestRaw(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${pat}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers ?? {}),
    },
  });

  const text = await response.text();
  const data = text ? safeJsonParse(text) : null;

  return {
    ok: response.ok,
    status: response.status,
    data,
  };
}

async function jiraBinaryRequest(url, options = {}) {
  const targetUrl = url.startsWith("http://") || url.startsWith("https://") ? url : `${baseUrl}${url}`;
  const response = await fetch(targetUrl, {
    ...options,
    headers: {
      Authorization: `Bearer ${pat}`,
      ...(options.headers ?? {}),
    },
  });

  const arrayBuffer = await response.arrayBuffer();

  if (!response.ok) {
    const text = Buffer.from(arrayBuffer).toString("utf8");
    throw new Error(`Jira binary request failed (${response.status}): ${text}`);
  }

  return Buffer.from(arrayBuffer);
}

async function jiraUploadAttachment(issueKey, filename, buffer, mimeType) {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mimeType || "application/octet-stream" }), filename);

  return jiraRequest(`/rest/api/2/issue/${encodeURIComponent(issueKey)}/attachments`, {
    method: "POST",
    body: form,
    headers: {
      "X-Atlassian-Token": "no-check",
    },
  });
}

const issueFields =
  "summary,description,status,assignee,reporter,issuetype,project,priority,created,updated";
const issueFieldsWithImages = `${issueFields},attachment`;
const linkedIssueFields = "summary,status,issuetype";
const fullIssueFields = "*all";

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "jira_test_connection",
      description: "Verify that the Jira PAT works and return the current user profile.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
    {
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
    {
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
            type: "number",
            description: "Maximum number of image attachments to include. Defaults to 5, max 10.",
          },
        },
        required: ["issueKey"],
        additionalProperties: false,
      },
    },
    {
      name: "jira_get_attachment",
      description:
        "Fetch Jira attachment metadata and optionally include attachment content. When includeContent is true, raw attachment bytes are returned as base64 in the JSON payload; image attachments also include MCP image preview content.",
      inputSchema: {
        type: "object",
        properties: {
          attachmentId: {
            type: "string",
            description: "Jira attachment id",
          },
          includeContent: {
            type: "boolean",
            description:
              "When true, download the attachment content and return raw bytes as base64 in contentBase64. Defaults to false.",
          },
        },
        required: ["attachmentId"],
        additionalProperties: false,
      },
    },
    {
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
    {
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
    {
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
    {
      name: "jira_add_attachment",
      description: "Upload a file attachment to a Jira issue using base64-encoded content.",
      inputSchema: {
        type: "object",
        properties: {
          issueKey: {
            type: "string",
            description: "Jira issue key, for example ABC-123",
          },
          filename: {
            type: "string",
            description: "Filename to store in Jira",
          },
          contentBase64: {
            type: "string",
            description: "Base64-encoded file content",
          },
          mimeType: {
            type: "string",
            description: "Optional MIME type, for example image/png",
          },
        },
        required: ["issueKey", "filename", "contentBase64"],
        additionalProperties: false,
      },
    },
    {
      name: "jira_add_comment_with_attachment",
      description:
        "Upload an attachment to a Jira issue and then post a comment that references it, with optional inline image markup.",
      inputSchema: {
        type: "object",
        properties: {
          issueKey: {
            type: "string",
            description: "Jira issue key, for example ABC-123",
          },
          comment: {
            type: "string",
            description: "Comment body to post after the attachment upload",
          },
          filename: {
            type: "string",
            description: "Filename to store in Jira",
          },
          contentBase64: {
            type: "string",
            description: "Base64-encoded file content",
          },
          mimeType: {
            type: "string",
            description: "Optional MIME type, for example image/png",
          },
          embedInline: {
            type: "boolean",
            description:
              "When true, add Jira wiki-style inline image markup for image attachments. Defaults to true.",
          },
        },
        required: ["issueKey", "filename", "contentBase64"],
        additionalProperties: false,
      },
    },
    {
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
    {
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
    {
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
            description: "Optional start timestamp in Jira format, for example 2026-04-09T09:00:00.000-0400",
          },
        },
        required: ["issueKey", "timeSpent"],
        additionalProperties: false,
      },
    },
    {
      name: "jira_list_projects",
      description: "List Jira projects visible to the PAT. Useful for validating access and choosing a default project.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
    {
      name: "jira_get_create_meta",
      description: "Inspect issue creation metadata for a project, optionally filtered to a specific issue type. Falls back to project issue types and statuses when this Jira tenant does not expose createmeta.",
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
    {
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
            type: "number",
            description: "Maximum number of issues to return. Default is 10.",
          },
        },
        required: ["jql"],
        additionalProperties: false,
      },
    },
    {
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
    {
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
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  switch (name) {
    case "jira_test_connection": {
      const result = await jiraRequest("/rest/api/2/myself");
      return json(result);
    }

    case "jira_get_issue": {
      const issueKey = encodeURIComponent(requiredString(args.issueKey, "issueKey"));
      const result = await jiraRequest(
        `/rest/api/2/issue/${issueKey}?fields=${encodeURIComponent(fullIssueFields)}&expand=names`
      );
      return json({
        issue: result,
        acceptanceCriteria: extractAcceptanceCriteria(result),
      });
    }

    case "jira_get_issue_with_images": {
      const issueKey = encodeURIComponent(requiredString(args.issueKey, "issueKey"));
      const includeImageData = optionalBoolean(args.includeImageData, true);
      const maxImages = optionalNumber(args.maxImages, 5, 1, 10);
      const result = await jiraRequest(
        `/rest/api/2/issue/${issueKey}?fields=${encodeURIComponent(fullIssueFields)}&expand=names`
      );

      const attachments = Array.isArray(result?.fields?.attachment) ? result.fields.attachment : [];
      const imageAttachments = attachments.filter(isImageAttachment).slice(0, maxImages);

      const imageContent = includeImageData
        ? await Promise.all(
            imageAttachments.map(async (attachment) => {
              const data = await jiraBinaryRequest(attachment.content);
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
    }

    case "jira_get_attachment": {
      const attachmentId = encodeURIComponent(requiredString(args.attachmentId, "attachmentId"));
      const includeContent = optionalBoolean(args.includeContent, false);
      const result = await jiraRequest(`/rest/api/2/attachment/${attachmentId}`);
      const attachment = summarizeAttachment(result);

      if (!includeContent) {
        return json(attachment);
      }

      const data = await jiraBinaryRequest(result.content);
      const attachmentWithContent = summarizeAttachmentWithContent(result, data);
      if (isImageAttachment(result)) {
        return mixedContent(attachmentWithContent, [
          {
            type: "image",
            mimeType: result.mimeType || "image/png",
            data: data.toString("base64"),
          },
        ]);
      }

      return json(attachmentWithContent);
    }

    case "jira_list_issue_comments": {
      const issueKey = encodeURIComponent(requiredString(args.issueKey, "issueKey"));
      const result = await jiraRequest(`/rest/api/2/issue/${issueKey}/comment`);
      const comments = Array.isArray(result?.comments) ? result.comments.map(summarizeComment) : [];
      return json({
        issueKey: decodeURIComponent(issueKey),
        total: result?.total ?? comments.length,
        comments,
      });
    }

    case "jira_transition_issue": {
      const issueKeyRaw = requiredString(args.issueKey, "issueKey");
      const issueKey = encodeURIComponent(issueKeyRaw);
      const transitionId = optionalString(args.transitionId);
      const comment = optionalString(args.comment);

      if (!transitionId) {
        const result = await jiraRequest(`/rest/api/2/issue/${issueKey}/transitions`);
        const transitions = Array.isArray(result?.transitions)
          ? result.transitions.map(summarizeTransition)
          : [];
        return json({
          issueKey: issueKeyRaw,
          transitions,
        });
      }

      await jiraRequest(`/rest/api/2/issue/${issueKey}/transitions`, {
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

      return json({
        issueKey: issueKeyRaw,
        transitioned: true,
        transitionId,
        ...(comment ? { commentAdded: true } : {}),
      });
    }

    case "jira_update_issue": {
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

      await jiraRequest(`/rest/api/2/issue/${issueKey}`, {
        method: "PUT",
        body: JSON.stringify({ fields }),
      });

      return json({
        issueKey: issueKeyRaw,
        updated: true,
        fields: Object.keys(fields),
      });
    }

    case "jira_add_attachment": {
      const issueKey = requiredString(args.issueKey, "issueKey");
      const filename = requiredString(args.filename, "filename");
      const content = decodeBase64(args.contentBase64, "contentBase64");
      const mimeType = optionalString(args.mimeType);
      const result = await jiraUploadAttachment(issueKey, filename, content, mimeType);
      return json(Array.isArray(result) ? result.map(summarizeAttachment) : result);
    }

    case "jira_add_comment_with_attachment": {
      const issueKey = requiredString(args.issueKey, "issueKey");
      const filename = requiredString(args.filename, "filename");
      const content = decodeBase64(args.contentBase64, "contentBase64");
      const mimeType = optionalString(args.mimeType);
      const comment = optionalString(args.comment);
      const embedInline = optionalBoolean(args.embedInline, true);

      const uploadResult = await jiraUploadAttachment(issueKey, filename, content, mimeType);
      const uploadedAttachmentRaw = Array.isArray(uploadResult) ? uploadResult[0] : uploadResult;

      if (!uploadedAttachmentRaw) {
        throw new Error("Jira did not return uploaded attachment metadata");
      }

      const uploadedAttachment = summarizeAttachment(uploadedAttachmentRaw);
      const commentBody = buildCommentWithAttachmentBody(comment, uploadedAttachment, embedInline);
      const commentResult = await jiraRequest(
        `/rest/api/2/issue/${encodeURIComponent(issueKey)}/comment`,
        {
          method: "POST",
          body: JSON.stringify({ body: commentBody }),
        }
      );

      return json({
        issueKey,
        attachment: uploadedAttachment,
        comment: summarizeComment(commentResult),
        embedInline,
      });
    }

    case "jira_get_issue_links": {
      const issueKeyRaw = requiredString(args.issueKey, "issueKey");
      const issueKey = encodeURIComponent(issueKeyRaw);
      const result = await jiraRequest(
        `/rest/api/2/issue/${issueKey}?fields=${encodeURIComponent(`issuelinks,${linkedIssueFields}`)}`
      );
      const links = Array.isArray(result?.fields?.issuelinks)
        ? result.fields.issuelinks.map(summarizeIssueLink)
        : [];
      return json({
        issueKey: issueKeyRaw,
        total: links.length,
        links,
      });
    }

    case "jira_get_worklog": {
      const issueKeyRaw = requiredString(args.issueKey, "issueKey");
      const issueKey = encodeURIComponent(issueKeyRaw);
      const result = await jiraRequest(`/rest/api/2/issue/${issueKey}/worklog`);
      const worklogs = Array.isArray(result?.worklogs) ? result.worklogs.map(summarizeWorklog) : [];
      return json({
        issueKey: issueKeyRaw,
        total: result?.total ?? worklogs.length,
        worklogs,
      });
    }

    case "jira_add_worklog": {
      const issueKeyRaw = requiredString(args.issueKey, "issueKey");
      const issueKey = encodeURIComponent(issueKeyRaw);
      const timeSpent = requiredString(args.timeSpent, "timeSpent");
      const comment = optionalString(args.comment);
      const started = optionalString(args.started);

      const result = await jiraRequest(`/rest/api/2/issue/${issueKey}/worklog`, {
        method: "POST",
        body: JSON.stringify({
          timeSpent,
          ...(comment ? { comment } : {}),
          ...(started ? { started } : {}),
        }),
      });

      return json(summarizeWorklog(result));
    }

    case "jira_list_projects": {
      const result = await jiraRequest("/rest/api/2/project");
      return json(result);
    }

    case "jira_get_create_meta": {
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

      const createMeta = await jiraRequestRaw(`/rest/api/2/issue/createmeta?${params.toString()}`);
      if (createMeta.ok) {
        return json({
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

      const project = await jiraRequest(`/rest/api/2/project/${encodeURIComponent(projectKey)}`);
      const statuses = await jiraRequest(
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

      return json({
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

    case "jira_search": {
      const jql = requiredString(args.jql, "jql");
      const maxResults = Number.isFinite(args.maxResults)
        ? Math.min(Math.max(args.maxResults, 1), 50)
        : 10;
      const params = new URLSearchParams({
        jql,
        maxResults: String(maxResults),
        fields: "summary,status,assignee,issuetype,project,priority,updated",
      });
      const result = await jiraRequest(`/rest/api/2/search?${params.toString()}`);
      return json(result);
    }

    case "jira_create_issue": {
      const projectKey = (args.projectKey || defaultProject || "").trim();
      if (!projectKey) {
        throw new Error("Missing projectKey and JIRA_DEFAULT_PROJECT is not set");
      }

      const issueType = requiredString(args.issueType, "issueType");
      const summary = requiredString(args.summary, "summary");
      const description =
        typeof args.description === "string" ? args.description.trim() : "";

      const result = await jiraRequest("/rest/api/2/issue", {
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
      return json(result);
    }

    case "jira_add_comment": {
      const issueKey = encodeURIComponent(requiredString(args.issueKey, "issueKey"));
      const comment = requiredString(args.comment, "comment");
      const result = await jiraRequest(`/rest/api/2/issue/${issueKey}/comment`, {
        method: "POST",
        body: JSON.stringify({ body: comment }),
      });
      return json(result);
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
