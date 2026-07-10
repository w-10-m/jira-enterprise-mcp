import assert from "node:assert/strict";
import test from "node:test";
import { normalizeBaseUrl, readConfig, resolveJiraUrl } from "../src/config.js";
import { decodeBase64, optionalInteger } from "../src/validation.js";

test("normalizeBaseUrl trims trailing slashes and validates protocol", () => {
  assert.equal(normalizeBaseUrl("https://jira.example.com///"), "https://jira.example.com");
  assert.equal(normalizeBaseUrl("https://jira.example.com/jira/"), "https://jira.example.com/jira");
  assert.throws(() => normalizeBaseUrl("ftp://jira.example.com"), /http or https/);
  assert.throws(() => normalizeBaseUrl("https://jira.example.com?x=1"), /query string/);
});

test("readConfig trims configured values and applies safe defaults", () => {
  const config = readConfig({
    JIRA_BASE_URL: "https://jira.example.com/",
    JIRA_PAT: " token ",
    JIRA_DEFAULT_PROJECT: " ABC ",
  });

  assert.equal(config.baseUrl, "https://jira.example.com");
  assert.equal(config.pat, "token");
  assert.equal(config.defaultProject, "ABC");
  assert.equal(config.requestTimeoutMs, 30_000);
  assert.equal(config.maxAttachmentBytes, 25 * 1024 * 1024);
});

test("readConfig rejects invalid numeric environment settings", () => {
  assert.throws(
    () =>
      readConfig({
        JIRA_BASE_URL: "https://jira.example.com",
        JIRA_PAT: "token",
        JIRA_REQUEST_TIMEOUT_MS: "fast",
      }),
    /JIRA_REQUEST_TIMEOUT_MS/
  );
});

test("decodeBase64 accepts canonical base64 and rejects malformed content", () => {
  assert.equal(decodeBase64("aGVsbG8=", "content").toString("utf8"), "hello");
  assert.equal(decodeBase64("aG Vs\nbG8=", "content").toString("utf8"), "hello");
  assert.throws(() => decodeBase64("not-valid!", "content"), /Invalid base64/);
  assert.throws(() => decodeBase64("abcde", "content"), /Invalid base64/);
});

test("optionalInteger clamps and truncates numeric tool arguments", () => {
  assert.equal(optionalInteger(undefined, 10, 1, 50), 10);
  assert.equal(optionalInteger(3.9, 10, 1, 50), 3);
  assert.equal(optionalInteger(0, 10, 1, 50), 1);
  assert.equal(optionalInteger(500, 10, 1, 50), 50);
});

test("resolveJiraUrl keeps credentialed requests on the Jira origin", () => {
  assert.equal(
    resolveJiraUrl("https://jira.example.com/jira", "/secure/attachment/1/file.png"),
    "https://jira.example.com/jira/secure/attachment/1/file.png"
  );
  assert.equal(
    resolveJiraUrl("https://jira.example.com/jira", "secure/attachment/1/file.png"),
    "https://jira.example.com/jira/secure/attachment/1/file.png"
  );
  assert.throws(
    () => resolveJiraUrl("https://jira.example.com", "https://files.example.com/file.png"),
    /non-Jira URL/
  );
  assert.throws(
    () => resolveJiraUrl("https://jira.example.com", "//files.example.com/file.png"),
    /Invalid/
  );
});
