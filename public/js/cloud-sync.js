import * as S from "./store.js";
import { api, net, loggedIn, onNet } from "./api.js";
import { getBlob, putFile } from "./files.js";
import {
  changes,
  mergeChanges,
  readPath,
  writePath,
  reconcileState,
} from "./change-set.js";
import { resumeJobs } from "./remote-jobs.js";
import { stableJson, normalizeVersions } from "./stable-json.js";

const bases = new Map(),
  revisions = new Map();
let syncing = false,
  timer,
  accountId = null;
const snapshot = (h) => {
  S.conversation(h);
  const { cloud, queuedChat, activeConversationId, conversationDrafts, ...state } = h;
  return structuredClone(state);
};
const equal = (a, b) => stableJson(a) === stableJson(b);
const ensure = (response) => {
  if (!response.ok)
    throw Object.assign(
      new Error(
        response.data.message ||
          "Chưa đồng bộ được. Dữ liệu vẫn được giữ trên thiết bị.",
      ),
      { status: response.status },
    );
  return response.data;
};
const to64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768)
    s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};
async function sendFiles(h, docs = h.docs) {
  h.cloud ||= {};
  const uploaded = (h.cloud.files ||= []);
  for (const doc of docs) {
    if (uploaded.includes(doc.id)) continue;
    const blob = await getBlob(doc.id);
    if (!blob) throw new Error("Thiếu tệp " + doc.name + " trên thiết bị.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const digest = [
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    ]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
    const chunk = 384 * 1024,
      parts = Math.max(1, Math.ceil(bytes.length / chunk));
    for (let part = 0; part < parts; part++)
      ensure(
        await api(`workspace-files/${h.id}/${doc.id}`, {
          method: "PUT",
          signal: AbortSignal.timeout(30_000),
          body: {
            part,
            parts,
            mime:
              blob.type ||
              (doc.type === "sheet"
                ? /\.xlsx$/i.test(doc.name)
                  ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  : /\.xls$/i.test(doc.name)
                    ? "application/vnd.ms-excel"
                    : "text/csv"
                : doc.type),
            digest,
            data: to64(bytes.subarray(part * chunk, (part + 1) * chunk)),
          },
        }),
      );
    // Verify complete bytes before declaring the file synchronized.
    ensure(
      await api(`workspace-files/${h.id}/${doc.id}/link`, {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        body: { verifyOnly: true },
      }),
    );
    uploaded.push(doc.id);
  }
}
async function receiveFiles(h, docs = h.docs) {
  for (const doc of docs) {
    if (await getBlob(doc.id)) continue;
    const link = ensure(
      await api(`workspace-files/${h.id}/${doc.id}/link`, {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        body: {},
      }),
    );
    const chunks = [];
    for (let part = 0; part < (link.parts || 1); part++) {
      const response = await fetch(
        link.url + (link.parts ? "&part=" + part : ""),
        { signal: AbortSignal.timeout(30_000) },
      );
      if (!response.ok) throw new Error("Chưa tải được " + doc.name + ".");
      chunks.push(await response.arrayBuffer());
    }
    const blob = new Blob(chunks, { type: link.mime || doc.type });
    if (link.digest) {
      const digest = [
        ...new Uint8Array(
          await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
        ),
      ]
        .map((x) => x.toString(16).padStart(2, "0"))
        .join("");
      if (digest !== link.digest)
        throw new Error("Tệp " + doc.name + " chưa tải đủ.");
    }
    await putFile(doc.id, blob);
    const synced = (h.cloud ||= {}).files ||= [];
    if (!synced.includes(doc.id)) synced.push(doc.id);
  }
}
export function mergeProjectState(base, local, remote) {
  const result = mergeChanges(base, local, remote);
  // Merge records by identity. Document removals participate in the three-way merge.
  for (const field of ["chat", "changelog", "docs", "turns"]) {
    if (![base?.[field], local[field], remote[field]].every(Array.isArray))
      continue;
    const baseline = new Map(base[field].map((x) => [x.id, x]));
    const merged = new Map(remote[field].map((x) => [x.id, x]));
    let conflict = false;
    const localEntries = new Map(local[field].map((x) => [x.id, x]));
    const ids = field === "docs" ? new Set([...baseline.keys(), ...localEntries.keys()]) : localEntries.keys();
    for (const id of ids) {
      const entry = localEntries.get(id);
      const previous = baseline.get(id);
      const current = merged.get(id);
      if (field === "docs") {
        if (equal(entry, previous) || equal(entry, current)) continue;
        if (!equal(current, previous)) { conflict = true; break; }
        if (entry) merged.set(id, entry);
        else merged.delete(id);
        continue;
      }
      if (
        current &&
        !equal(current, entry) &&
        !equal(current, previous) &&
        !equal(entry, previous)
      ) {
        conflict = true;
        break;
      }
      if (!current || !equal(entry, previous)) merged.set(id, entry);
    }
    if (!conflict) {
      result.merged[field] = [...merged.values()].sort(
        (a, b) => (a.at || 0) - (b.at || 0),
      );
      result.conflicts = result.conflicts.filter((path) => path !== field);
    }
  }
  return result;
}
export async function syncProject(h = S.home()) {
  if (
    !loggedIn() ||
    syncing ||
    (h.cloud?.owner && h.cloud.owner !== net.me.id) ||
    S.ui.cloudConflict
  )
    return;
  syncing = true;
  S.ui.cloudProjectId = h.id;
  S.ui.cloudState = "syncing";
  S.refresh("save");
  const owner = net.me.id;
  try {
    const local = snapshot(h);
    const knownBase = bases.get(h.id);
    const knownRevision = knownBase ? revisions.get(h.id) : null;
    const path = "workspaces/" + h.id;
    const response = await api(knownRevision ? path + "?revision=" + knownRevision : path, { signal: AbortSignal.timeout(30_000) });
    if (accountId !== owner || net.me?.id !== owner) return;
    let remote = null,
      revision = 0;
    if (response.ok) {
      remote = response.data.unchanged ? knownBase : response.data.state;
      if (!response.data.unchanged) normalizeVersions(remote);
      revision = response.data.revision;
    } else if (response.status !== 404) ensure(response);
    let next = local;
    if (remote && !equal(remote, local)) {
      const base = bases.get(h.id) || h.cloud?.base;
      const merged = base
        ? mergeProjectState(base, local, remote)
        : { merged: remote, conflicts: ["project"] };
      if (merged.conflicts.length) {
        S.ui.cloudConflict = {
          projectId: h.id,
          remote,
          local,
          revision,
          fields: merged.conflicts,
          merged: merged.merged,
          choices: {},
        };
        S.ui.cloudState = "conflict";
        S.refresh("view");
        return;
      }
      next = merged.merged;
    }
    const saved = remote && equal(remote, next) ? { revision } : ensure(
      await api(path, {
        method: "PUT",
        body: { revision, state: next },
        signal: AbortSignal.timeout(30_000),
      }),
    );
    if (net.me?.id !== owner) return;
    // Preserve edits made while awaiting the server.
    const during = changes(local, snapshot(h));
    const merged = mergeChanges(local, snapshot(h), next);
    if (!merged.conflicts.length)
      reconcileState(h, { ...merged.merged, cloud: h.cloud, queuedChat:h.queuedChat,activeConversationId:h.activeConversationId,conversationDrafts:h.conversationDrafts });
    h.cloud = { ...(h.cloud || {}), owner, base: next };
    bases.set(h.id, next);
    revisions.set(h.id, saved.revision);
    let fileError;
    const remoteIds = new Set(remote?.docs.map(doc => doc.id));
    for (const doc of next.docs) {
      if (accountId !== owner || net.me?.id !== owner) return;
      try {
        if (remoteIds.has(doc.id)) await receiveFiles(h, [doc]);
        await sendFiles(h, [doc]);
      } catch (error) {
        fileError ||= error;
      }
    }
    S.ui.cloudState = during.length ? "pending" : "synced";
    S.persist();
    if (fileError) throw fileError;
    S.refresh("view");
  } catch (error) {
    S.ui.cloudState = "error";
    S.ui.cloudError = error.message;
    S.refresh("save");
  } finally {
    syncing = false;
  }
}
export async function resolveConflict(useRemote) {
  const conflict = S.ui.cloudConflict;
  if (!conflict || conflict.projectId !== S.home().id) return;
  const h = S.home();
  // Keep a recoverable copy of the other device's data before resolving.
  h.cloud ||= {};
  h.cloud.conflictBackup = structuredClone(
    useRemote ? snapshot(h) : conflict.remote,
  );
  if (
    useRemote == null &&
    conflict.fields.some((field) => !(field in conflict.choices))
  )
    return;
  let next = structuredClone(conflict.merged || conflict.remote);
  for (const field of conflict.fields) {
    const source =
      (useRemote ?? conflict.choices[field]) ? conflict.remote : conflict.local;
    if (field === "project") next = structuredClone(source);
    else writePath(next, field.split("."), readPath(source, field.split(".")));
  }
  const during = mergeChanges(conflict.local, snapshot(h), next);
  if (during.conflicts.length) {
    conflict.local = snapshot(h);
    conflict.fields = during.conflicts;
    conflict.merged = during.merged;
    conflict.choices = {};
    S.refresh("agent");
    return;
  }
  reconcileState(h, { ...during.merged, cloud: h.cloud, queuedChat:h.queuedChat,activeConversationId:h.activeConversationId,conversationDrafts:h.conversationDrafts });
  bases.set(h.id, conflict.remote);
  revisions.set(h.id, conflict.revision);
  S.ui.cloudConflict = null;
  S.touch();
  await syncProject(h);
}
export function chooseConflictField(field, useRemote) {
  const conflict = S.ui.cloudConflict;
  if (!conflict?.fields.includes(field)) return;
  conflict.choices[field] = useRemote;
  S.refresh("agent");
}
let preferenceBase = { revision: 0, preferences: [] };
let preferenceSyncing = false;
async function syncPreferences() {
  if (!loggedIn() || preferenceSyncing || S.ui.preferenceConflict) return;
  preferenceSyncing = true;
  const owner = net.me.id;
  try {
    const server = ensure(await api("preferences"));
    if (net.me?.id !== owner) return;
    const local = S.db.personalPreferences || [];
    const asMap = (list) => Object.fromEntries(list.map((p) => [p.id, p]));
    const merged = mergeChanges(
      asMap(preferenceBase.preferences),
      asMap(local),
      asMap(server.preferences),
    );
    if (merged.conflicts.length) {
      S.ui.preferenceConflict = { remote: server, local };
      S.refresh("agent");
      return;
    }
    const next = Object.values(merged.merged);
    const saved = ensure(
      await api("preferences", {
        method: "PUT",
        body: { revision: server.revision, preferences: next },
      }),
    );
    if (net.me?.id !== owner) return;
    const during = mergeChanges(
      asMap(local),
      asMap(S.db.personalPreferences || []),
      asMap(saved.preferences),
    );
    if (!during.conflicts.length)
      S.db.personalPreferences = Object.values(during.merged);
    preferenceBase = saved;
    S.db.preferenceBase = { ...saved, owner };
    S.persist();
  } finally {
    preferenceSyncing = false;
  }
}
export function resolvePreferences(useRemote) {
  const conflict = S.ui.preferenceConflict;
  if (!conflict) return;
  preferenceBase = conflict.remote;
  if (useRemote) S.db.personalPreferences = conflict.remote.preferences;
  S.ui.preferenceConflict = null;
  S.touch();
}
export function startCloudSync() {
  const changed = () => {
    clearTimeout(timer);
    if (loggedIn())
      timer = setTimeout(() => {
        syncProject();
        syncPreferences().catch(() => {});
      }, 1000);
  };
  S.on((why) => {
    if (!["save", "view", "agent","conversation-selection"].includes(why)) {
      if (S.ui.cloudState === "synced") S.ui.cloudState = "pending";
      changed();
    }
  });
  onNet(async () => {
    if (!loggedIn()) {
      accountId = null;
      bases.clear();
      revisions.clear();
      preferenceBase = { revision: 0, preferences: [] };
      if (S.db.personalOwner && S.db.personalPreferences?.length) {
        S.db.preferenceBase = {
          ...S.db.preferenceBase,
          localPreferences: S.db.personalPreferences,
        };
        S.db.personalPreferences = [];
      }
      if (S.home().cloud?.owner) S.newHome("Nhà tôi");
      return;
    }
    if (accountId === net.me.id) return;
    accountId = net.me.id;
    const owner = accountId,
      active = S.home();
    if (S.db.personalOwner && S.db.personalOwner !== owner)
      S.db.personalPreferences = [];
    S.db.personalOwner = owner;
    if (S.db.preferenceBase?.owner === owner) {
      preferenceBase = S.db.preferenceBase;
      if (S.db.preferenceBase.localPreferences)
        S.db.personalPreferences = S.db.preferenceBase.localPreferences;
    }
    if (active.cloud?.owner && active.cloud.owner !== owner)
      S.newHome("Nhà tôi");
    let known = "";
    for (const h of Object.values(S.db.homes)) {
      if (h.cloud?.owner !== owner) continue;
      const next = known ? known + "," + h.id : h.id;
      if (next.length > 1200) break;
      known = next;
    }
    const listing = await api(known ? "workspaces?known=" + encodeURIComponent(known) : "workspaces");
    if (net.me?.id !== owner) return;
    if (listing.ok)
      for (const project of listing.data.projects) {
        if (S.db.homes[project.project_key] || !project.state) continue;
        const h = project.state;
        h.cloud = { owner, files: [], base: structuredClone(project.state) };
        S.upgradeHome(h, { remote: true });
        S.db.homes[h.id] = h;
        bases.set(h.id, snapshot(h));
        revisions.set(h.id, project.revision);
      }
    if (
      listing.ok &&
      listing.data.projects.length &&
      !S.home().chat.length &&
      !S.home().docs.length &&
      Object.keys(S.home().facts).length <= 1
    )
      S.switchHome(listing.data.projects[0].project_key);
    await syncProject();
    resumeJobs();
    await syncPreferences().catch(() => {});
  });
  addEventListener("online", changed);
  setInterval(() => {
    if (loggedIn()) syncProject();
  }, 30000);
}
