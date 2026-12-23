/** Serializes a value for an inline script without allowing a less-than sign through. */
export function safeInlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
