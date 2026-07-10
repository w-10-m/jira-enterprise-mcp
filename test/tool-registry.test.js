import assert from "node:assert/strict";
import test from "node:test";
import { createToolRegistry } from "../src/tools/registry.js";

test("tool registry exposes every Jira MCP tool exactly once", () => {
  const registry = createToolRegistry({
    jira: fakeJira(),
    defaultProject: "ABC",
  });

  assert.deepEqual(
    registry.definitions.map((definition) => definition.name).sort(),
    [
      "jira_add_attachment",
      "jira_add_comment",
      "jira_add_comment_with_attachment",
      "jira_add_worklog",
      "jira_create_issue",
      "jira_get_attachment",
      "jira_get_create_meta",
      "jira_get_issue",
      "jira_get_issue_links",
      "jira_get_issue_with_images",
      "jira_get_worklog",
      "jira_list_issue_comments",
      "jira_list_projects",
      "jira_search",
      "jira_test_connection",
      "jira_transition_issue",
      "jira_update_issue",
    ]
  );
});

test("tool registry rejects unknown tool names", async () => {
  const registry = createToolRegistry({
    jira: fakeJira(),
    defaultProject: "ABC",
  });

  await assert.rejects(() => registry.handle("jira_missing_tool", {}), /Unknown tool/);
});

function fakeJira() {
  return {
    request: async () => {
      throw new Error("fake Jira request should not be called");
    },
    requestRaw: async () => {
      throw new Error("fake Jira request should not be called");
    },
    binaryRequest: async () => {
      throw new Error("fake Jira request should not be called");
    },
    uploadAttachment: async () => {
      throw new Error("fake Jira request should not be called");
    },
  };
}
