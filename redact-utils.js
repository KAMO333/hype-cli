const SENSITIVE_KEY_PATTERN =
  /token|auth|secret|key|password|cookie|session|jwt/i;

export function redactValue(key, value) {
  if (SENSITIVE_KEY_PATTERN.test(key)) {
    return value ? "[REDACTED]" : "";
  }
  if (typeof value === "string" && value.length > 300) {
    return `${value.slice(0, 300)}... [truncated]`;
  }
  return value;
}

export function redactObject(obj = {}) {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    result[key] = redactValue(key, value);
  }
  return result;
}

export function redactCookies(cookies = []) {
  return cookies.map((c) => ({
    name: c.name,
    domain: c.domain,
    path: c.path,
    httpOnly: c.httpOnly,
    secure: c.secure,
    value: SENSITIVE_KEY_PATTERN.test(c.name) ? "[REDACTED]" : "[present]",
  }));
}
