export function requiredString(value, fieldName) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing required string field: ${fieldName}`);
  }

  return value.trim();
}

export function optionalString(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function optionalBoolean(value, defaultValue = false) {
  return typeof value === "boolean" ? value : defaultValue;
}

export function optionalInteger(value, defaultValue, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultValue;
  }

  return Math.min(Math.max(Math.trunc(value), min), max);
}

export function decodeBase64(value, fieldName) {
  const input = requiredString(value, fieldName).replace(/\s/g, "");

  if (input.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(input)) {
    throw new Error(`Invalid base64 in field: ${fieldName}`);
  }

  const buffer = Buffer.from(input, "base64");
  const canonical = buffer.toString("base64").replace(/=+$/, "");
  const comparable = input.replace(/=+$/, "");

  if (canonical !== comparable) {
    throw new Error(`Invalid base64 in field: ${fieldName}`);
  }

  return buffer;
}
