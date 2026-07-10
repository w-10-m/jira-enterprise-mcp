import { resolveJiraUrl } from "./config.js";

export function createJiraClient(config) {
  const { baseUrl, pat, maxAttachmentBytes, requestTimeoutMs } = config;

  async function request(path, options = {}) {
    const response = await fetchWithTimeout(`${baseUrl}${path}`, {
      ...options,
      headers: jiraJsonHeaders(options),
    });

    const text = await response.text();
    const data = text ? safeJsonParse(text) : null;

    if (!response.ok) {
      const errorBody =
        data && typeof data === "object" ? JSON.stringify(data, null, 2) : text;
      throw new Error(`Jira request failed (${response.status}): ${truncateForError(errorBody)}`);
    }

    return data;
  }

  async function requestRaw(path, options = {}) {
    const response = await fetchWithTimeout(`${baseUrl}${path}`, {
      ...options,
      headers: jiraJsonHeaders(options),
    });

    const text = await response.text();
    const data = text ? safeJsonParse(text) : null;

    return {
      ok: response.ok,
      status: response.status,
      data,
    };
  }

  async function binaryRequest(url, options = {}) {
    const targetUrl = resolveJiraUrl(baseUrl, url);
    const response = await fetchWithTimeout(targetUrl, {
      ...options,
      headers: jiraAuthHeaders(options),
    });

    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxAttachmentBytes) {
      throw new Error(
        `Jira attachment is too large (${contentLength} bytes). Limit is ${maxAttachmentBytes} bytes.`
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const data = Buffer.from(arrayBuffer);

    if (!response.ok) {
      const text = data.toString("utf8");
      throw new Error(
        `Jira binary request failed (${response.status}): ${truncateForError(text)}`
      );
    }

    assertAttachmentSize(data);

    return data;
  }

  async function uploadAttachment(issueKey, filename, buffer, mimeType) {
    assertAttachmentSize(buffer);

    const form = new FormData();
    form.append(
      "file",
      new Blob([buffer], { type: mimeType || "application/octet-stream" }),
      filename
    );

    return request(`/rest/api/2/issue/${encodeURIComponent(issueKey)}/attachments`, {
      method: "POST",
      body: form,
      headers: {
        "X-Atlassian-Token": "no-check",
      },
    });
  }

  function jiraJsonHeaders(options = {}) {
    const headers = jiraAuthHeaders(options);
    if (!headers.has("Accept")) {
      headers.set("Accept", "application/json");
    }

    if (typeof options.body === "string" && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    return headers;
  }

  function jiraAuthHeaders(options = {}) {
    const headers = new Headers(options.headers ?? {});
    headers.set("Authorization", `Bearer ${pat}`);
    return headers;
  }

  async function fetchWithTimeout(url, options = {}) {
    try {
      return await fetch(url, {
        ...options,
        signal: options.signal ?? AbortSignal.timeout(requestTimeoutMs),
      });
    } catch (error) {
      if (error?.name === "AbortError" || error?.name === "TimeoutError") {
        throw new Error(`Jira request timed out after ${requestTimeoutMs}ms`);
      }

      throw error;
    }
  }

  function assertAttachmentSize(buffer) {
    if (buffer.byteLength > maxAttachmentBytes) {
      throw new Error(
        `Attachment is too large (${buffer.byteLength} bytes). Limit is ${maxAttachmentBytes} bytes.`
      );
    }
  }

  return {
    request,
    requestRaw,
    binaryRequest,
    uploadAttachment,
  };
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function truncateForError(value) {
  const text = typeof value === "string" ? value : String(value);
  return text.length > 4_000 ? `${text.slice(0, 4_000)}...` : text;
}
