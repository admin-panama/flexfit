// PostgreSQL jsonb can reorder object keys; versions and conflicts compare values.
export const stableJson = (value) =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((key) => [key, v[key]]),
        )
      : v,
  );
export function normalizeVersions(value) {
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (
      ["basis", "inputVersion", "itemsHash"].includes(key) &&
      typeof item === "string"
    ) {
      try {
        value[key] = stableJson(JSON.parse(item));
      } catch {}
    } else if (item && typeof item === "object") normalizeVersions(item);
  }
}
