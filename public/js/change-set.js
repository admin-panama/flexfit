// Paths identify individual fields so undo can preserve later edits.
import { stableJson } from "./stable-json.js";
const same = (a, b) => stableJson(a) === stableJson(b);
const object = (x) => x && typeof x === "object" && !Array.isArray(x);
export function changes(before, after, path = []) {
  if (same(before, after)) return [];
  const entities =
    path[0] === "rooms" ||
    path[0] === "variants" ||
    path[0] === "references" ||
    path[0] === "results" ||
    path.slice(0, 3).join(".") === "flows.boq.items";
  if (
    entities &&
    Array.isArray(before) &&
    Array.isArray(after) &&
    [...before, ...after].every((v) => v && typeof v.id === "string")
  ) {
    const ids = [...new Set([...before, ...after].map((v) => v.id))];
    return ids.flatMap((id) =>
      changes(
        before.find((v) => v.id === id),
        after.find((v) => v.id === id),
        [...path, "@id:" + id],
      ),
    );
  }
  if (path[0] === "facts" && path.length === 2)
    return [{ path, before, after }];
  if (object(before) && object(after))
    return [
      ...new Set([...Object.keys(before), ...Object.keys(after)]),
    ].flatMap((key) => changes(before[key], after[key], [...path, key]));
  return [{ path, before, after }];
}
export function readPath(value, path) {
  return path.reduce(
    (v, k) =>
      Array.isArray(v) && k.startsWith("@id:")
        ? v.find((item) => item.id === k.slice(4))
        : v?.[k],
    value,
  );
}
export function writePath(value, path, next) {
  if (
    path.some((key) => ["__proto__", "constructor", "prototype"].includes(key))
  )
    throw new Error("Đường dẫn dữ liệu không hợp lệ.");
  let parent = value;
  for (const key of path.slice(0, -1)) {
    if (Array.isArray(parent) && key.startsWith("@id:")) {
      let entry = parent.find((item) => item.id === key.slice(4));
      if (!entry) {
        entry = { id: key.slice(4) };
        parent.push(entry);
      }
      parent = entry;
    } else parent = parent[key] ||= {};
  }
  const key = path.at(-1);
  if (Array.isArray(parent) && key.startsWith("@id:")) {
    const index = parent.findIndex((item) => item.id === key.slice(4));
    if (next === undefined) {
      if (index >= 0) parent.splice(index, 1);
    } else if (index >= 0) parent[index] = structuredClone(next);
    else parent.push(structuredClone(next));
  } else if (next === undefined) delete parent[key];
  else parent[key] = structuredClone(next);
}
export function reverseChanges(value, patches) {
  let applied = 0,
    skipped = 0;
  for (const patch of [...patches].reverse()) {
    if (!same(readPath(value, patch.path), patch.after)) {
      skipped++;
      continue;
    }
    writePath(value, patch.path, patch.before);
    applied++;
  }
  return { applied, skipped };
}
export function mergeChanges(base, local, remote) {
  const merged = structuredClone(remote),
    conflicts = [];
  for (const patch of changes(base, local)) {
    const current = readPath(remote, patch.path);
    if (same(current, patch.before) || same(current, patch.after))
      writePath(merged, patch.path, patch.after);
    else conflicts.push(patch.path.join("."));
  }
  return { merged, conflicts };
}

// Async actions hold references to jobs, turns and flow state. Keep those identities on sync.
export function reconcileState(target, source) {
  if (target === source) return target;
  if (Array.isArray(target) && Array.isArray(source)) {
    const byId = new Map(
      target
        .filter((item) => item && typeof item === "object" && item.id)
        .map((item) => [item.id, item]),
    );
    const next = source.map((item, index) =>
      reconcileState(item?.id ? byId.get(item.id) : target[index], item),
    );
    target.splice(0, target.length, ...next);
    return target;
  }
  if (object(target) && object(source)) {
    for (const key of Object.keys(target))
      if (!(key in source)) delete target[key];
    for (const [key, value] of Object.entries(source)) {
      if (["__proto__", "constructor", "prototype"].includes(key)) continue;
      target[key] = reconcileState(target[key], value);
    }
    return target;
  }
  return source === undefined ? undefined : structuredClone(source);
}
