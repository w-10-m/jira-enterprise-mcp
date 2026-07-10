export function isImageAttachment(attachment) {
  const mimeType = typeof attachment?.mimeType === "string" ? attachment.mimeType : "";
  if (mimeType.startsWith("image/")) {
    return true;
  }

  const filename =
    typeof attachment?.filename === "string" ? attachment.filename.toLowerCase() : "";
  return [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].some((ext) =>
    filename.endsWith(ext)
  );
}

export function summarizeAttachment(attachment) {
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

export function summarizeAttachmentWithContent(attachment, data) {
  return {
    ...summarizeAttachment(attachment),
    contentEncoding: "base64",
    contentBase64: data.toString("base64"),
  };
}

export function summarizeComment(comment) {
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

export function summarizeTransition(transition) {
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

export function summarizeIssueLink(link) {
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

export function summarizeWorklog(worklog) {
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

export function extractAcceptanceCriteria(issue) {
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

export function buildCommentWithAttachmentBody(comment, attachment, embedInline) {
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
