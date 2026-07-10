import {
  buildCommentWithAttachmentBody,
  isImageAttachment,
  summarizeAttachment,
  summarizeAttachmentWithContent,
  summarizeComment,
} from "../jira-formatters.js";
import { jsonContent, mixedContent } from "../mcp-content.js";
import { decodeBase64, optionalBoolean, optionalString, requiredString } from "../validation.js";

export function createAttachmentTools({ jira }) {
  return [
    {
      definition: {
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
      handler: async (args) => {
        const attachmentId = encodeURIComponent(
          requiredString(args.attachmentId, "attachmentId")
        );
        const includeContent = optionalBoolean(args.includeContent, false);
        const result = await jira.request(`/rest/api/2/attachment/${attachmentId}`);
        const attachment = summarizeAttachment(result);

        if (!includeContent) {
          return jsonContent(attachment);
        }

        const data = await jira.binaryRequest(result.content);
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

        return jsonContent(attachmentWithContent);
      },
    },
    {
      definition: {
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
      handler: async (args) => {
        const issueKey = requiredString(args.issueKey, "issueKey");
        const filename = requiredString(args.filename, "filename");
        const content = decodeBase64(args.contentBase64, "contentBase64");
        const mimeType = optionalString(args.mimeType);
        const result = await jira.uploadAttachment(issueKey, filename, content, mimeType);
        return jsonContent(Array.isArray(result) ? result.map(summarizeAttachment) : result);
      },
    },
    {
      definition: {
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
      handler: async (args) => {
        const issueKey = requiredString(args.issueKey, "issueKey");
        const filename = requiredString(args.filename, "filename");
        const content = decodeBase64(args.contentBase64, "contentBase64");
        const mimeType = optionalString(args.mimeType);
        const comment = optionalString(args.comment);
        const embedInline = optionalBoolean(args.embedInline, true);

        const uploadResult = await jira.uploadAttachment(issueKey, filename, content, mimeType);
        const uploadedAttachmentRaw = Array.isArray(uploadResult) ? uploadResult[0] : uploadResult;

        if (!uploadedAttachmentRaw) {
          throw new Error("Jira did not return uploaded attachment metadata");
        }

        const uploadedAttachment = summarizeAttachment(uploadedAttachmentRaw);
        const commentBody = buildCommentWithAttachmentBody(comment, uploadedAttachment, embedInline);
        const commentResult = await jira.request(
          `/rest/api/2/issue/${encodeURIComponent(issueKey)}/comment`,
          {
            method: "POST",
            body: JSON.stringify({ body: commentBody }),
          }
        );

        return jsonContent({
          issueKey,
          attachment: uploadedAttachment,
          comment: summarizeComment(commentResult),
          embedInline,
        });
      },
    },
  ];
}
