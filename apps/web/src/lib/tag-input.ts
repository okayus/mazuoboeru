// Split what the author typed in a tags field into tag names. The separators are
// commas (ASCII, fullwidth, ideographic) and line breaks, not spaces: a tag name may
// contain spaces ("API Gateway"), which the server keeps (worker/domain/tag.ts). The
// server also normalizes a fullwidth comma to an ASCII one, so leaving it unsplit
// would store one tag with a comma inside.
export function splitTagInput(value: string): string[] {
  return value
    .split(/[,，、\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// The inverse for showing saved tags in the field. A name that itself contains a
// separator would not survive the round trip.
export function joinTagInput(tags: readonly string[]): string {
  return tags.join(", ");
}
