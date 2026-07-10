import { createAttachmentTools } from "./attachment-tools.js";
import { createCommentTools } from "./comment-tools.js";
import { createConnectionTools } from "./connection-tools.js";
import { createIssueTools } from "./issue-tools.js";
import { createLinkTools } from "./link-tools.js";
import { createTransitionTools } from "./transition-tools.js";
import { createWorklogTools } from "./worklog-tools.js";

export function createToolRegistry(deps) {
  const entries = [
    ...createConnectionTools(deps),
    ...createIssueTools(deps),
    ...createAttachmentTools(deps),
    ...createCommentTools(deps),
    ...createTransitionTools(deps),
    ...createLinkTools(deps),
    ...createWorklogTools(deps),
  ];

  const handlers = new Map();
  for (const entry of entries) {
    const name = entry.definition.name;
    if (handlers.has(name)) {
      throw new Error(`Duplicate tool registration: ${name}`);
    }

    handlers.set(name, entry.handler);
  }

  return {
    definitions: entries.map((entry) => entry.definition),
    async handle(name, args = {}) {
      const handler = handlers.get(name);
      if (!handler) {
        throw new Error(`Unknown tool: ${name}`);
      }

      return handler(args);
    },
  };
}
