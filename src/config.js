import { optionalString, requiredString } from "./validation.js";

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const MAX_REQUEST_TIMEOUT_MS = 300_000;
const DEFAULT_MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024;

export function readConfig(env = process.env) {
  return {
    baseUrl: normalizeBaseUrl(env.JIRA_BASE_URL),
    pat: requiredString(env.JIRA_PAT, "JIRA_PAT"),
    defaultProject: optionalString(env.JIRA_DEFAULT_PROJECT),
    requestTimeoutMs: readIntegerEnv(
      env,
      "JIRA_REQUEST_TIMEOUT_MS",
      DEFAULT_REQUEST_TIMEOUT_MS,
      1_000,
      MAX_REQUEST_TIMEOUT_MS
    ),
    maxAttachmentBytes: readIntegerEnv(
      env,
      "JIRA_MAX_ATTACHMENT_BYTES",
      DEFAULT_MAX_ATTACHMENT_BYTES,
      1,
      MAX_ATTACHMENT_BYTES
    ),
  };
}

export function normalizeBaseUrl(value) {
  const input = requiredString(value, "JIRA_BASE_URL").replace(/\/+$/, "");

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error("JIRA_BASE_URL must be a valid URL");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("JIRA_BASE_URL must use http or https");
  }

  if (parsed.search || parsed.hash) {
    throw new Error("JIRA_BASE_URL must not include a query string or fragment");
  }

  return input;
}

export function resolveJiraUrl(baseUrl, pathOrUrl) {
  const input = requiredString(pathOrUrl, "url");
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  const base = new URL(`${normalizedBaseUrl}/`);

  let target;
  try {
    if (input.startsWith("//")) {
      throw new Error("Protocol-relative Jira URLs are not supported");
    }

    target = /^[A-Za-z][A-Za-z\d+.-]*:/.test(input)
      ? new URL(input)
      : new URL(`${normalizedBaseUrl}${input.startsWith("/") ? "" : "/"}${input}`);
  } catch {
    throw new Error("Invalid Jira URL");
  }

  if (!["http:", "https:"].includes(target.protocol)) {
    throw new Error("Jira URL must use http or https");
  }

  if (target.origin !== base.origin) {
    throw new Error("Refusing to send Jira credentials to a non-Jira URL");
  }

  return target.toString();
}

function readIntegerEnv(env, name, defaultValue, min, max) {
  const raw = optionalString(env[name]);
  if (!raw) {
    return defaultValue;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }

  return parsed;
}
