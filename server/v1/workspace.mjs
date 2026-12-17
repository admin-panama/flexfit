import crypto from "node:crypto";
import { q, one, tx } from "../db.mjs";
import { fail, str, json, token, sha } from "./util.mjs";

let ready;
export function ensureWorkspace() {
  return (ready ||= (async () => {
    await q(`create table if not exists workspaces (
      account_id uuid not null references accounts(id), project_key text not null,
      revision integer not null default 1, state jsonb not null, updated_at timestamptz not null default now(),
      primary key(account_id, project_key))`);
    await q(`create table if not exists workspace_files (
      account_id uuid not null references accounts(id), project_key text not null, file_id text not null,
      part integer not null check(part >= 0), parts integer not null check(parts between 1 and 64),
      mime text not null, data bytea not null, digest text not null,
      primary key(account_id,project_key,file_id,part))`);
    await q(`create table if not exists workspace_links (
      digest text primary key, account_id uuid not null references accounts(id), project_key text not null,
      file_id text not null, expires_at timestamptz not null)`);
    await q(
      "create index if not exists workspace_links_expiry on workspace_links(expires_at)",
    );
    await q(`create table if not exists personal_preferences (
      account_id uuid primary key references accounts(id), revision integer not null default 1,
      preferences jsonb not null default '[]')`);
  })().catch((error) => {
    ready = null;
    throw error;
  }));
}
function owner(ctx) {
  if (!ctx.account) fail(401, "login_required", "Cần đăng nhập để đồng bộ.");
  return ctx.account.id;
}
const keyOf = (id) => {
  if (
    !/^[\w-]{1,100}$/.test(id || "") ||
    ["__proto__", "constructor", "prototype"].includes(id)
  )
    fail(400, "invalid_id");
  return id;
};
export async function list(ctx, query = {}) {
  const account = owner(ctx);
  await ensureWorkspace();
  const known = typeof query.known === "string" && query.known.length <= 1200
    ? query.known.split(",").filter(id => /^[\w-]{1,100}$/.test(id))
    : [];
  return {
    projects: await q(
      `select project_key, revision,
        case when project_key = any($2::text[]) then null else state end as state,
        updated_at from workspaces where account_id=$1 order by updated_at desc`,
      [account, known],
    ),
  };
}
export async function get(ctx, id, query = {}) {
  const account = owner(ctx);
  await ensureWorkspace();
  const known = Number(query.revision);
  const revision = Number.isInteger(known) && known > 0 && known <= 2147483647 ? known : null;
  const row = await one(
    "select revision,case when revision = $3 then null else state end as state from workspaces where account_id=$1 and project_key=$2",
    [account, keyOf(id), revision],
  );
  if (!row) fail(404, "not_found");
  return row.state === null ? { revision: row.revision, unchanged: true } : row;
}
export async function put(ctx, id, body) {
  const account = owner(ctx),
    key = keyOf(id),
    state = body.state;
  if (
    !state ||
    state.id !== key ||
    !state.facts ||
    !state.flows ||
    !Array.isArray(state.chat) ||
    !Array.isArray(state.docs) ||
    !Number.isInteger(body.revision) ||
    body.revision < 0
  )
    fail(400, "invalid_project");
  if (Buffer.byteLength(json(state)) > 3_800_000)
    fail(413, "too_large", "Dự án quá lớn để đồng bộ trong một lượt.");
  if(state.conversations!=null){
    const conversations=state.conversations;
    if(typeof conversations!=='object' || Array.isArray(conversations) || Object.entries(conversations).some(([id,c])=>!/^[-\w]{1,200}$/.test(id) || ['__proto__','constructor','prototype'].includes(id) || !c || c.id!==id || (c.title!=null && (typeof c.title!=='string' || c.title.length>120)) || (c.goal!=null && (typeof c.goal!=='string' || c.goal.length>1000)) || (c.archived!=null && typeof c.archived!=='boolean')) || state.chat.some(m=>m.conversationId!=null && !Object.hasOwn(conversations,m.conversationId)))fail(400,'invalid_conversations','Hội thoại không đúng cấu trúc hoặc có tin nhắn không thuộc hội thoại.');
  }
  await ensureWorkspace();
  return tx(async (t) => {
    if(state.conversations==null){const current=await t.one("select state ? 'conversations' as upgraded from workspaces where account_id=$1 and project_key=$2",[account,key]);if(current?.upgraded)fail(409,'client_update_required','Phiên ứng dụng này đã cũ. Tải lại trang trước khi đồng bộ để giữ các hội thoại đã lưu.');}
    const inserted = await t.one(
      `insert into workspaces(account_id,project_key,state) values($1,$2,$3::jsonb)
      on conflict do nothing returning revision`,
      [account, key, json(state)],
    );
    if (inserted) {
      if (body.revision !== 0)
        fail(
          409,
          "revision_conflict",
          "Dự án trên máy khác phiên bản máy chủ.",
        );
      return inserted;
    }
    const updated = await t.one(
      `update workspaces set state=$3::jsonb,revision=revision+1,updated_at=now()
      where account_id=$1 and project_key=$2 and revision=$4 returning revision`,
      [account, key, json(state), body.revision],
    );
    if (!updated)
      fail(409, "revision_conflict", "Dự án đã thay đổi trên thiết bị khác.");
    return updated;
  });
}
export async function upload(ctx, project, file, body) {
  const account = owner(ctx),
    key = keyOf(project);
  keyOf(file);
  const { part, parts, mime, data, digest } = body;
  if (
    !Number.isInteger(part) ||
    !Number.isInteger(parts) ||
    parts < 1 ||
    parts > 40 ||
    part < 0 ||
    part >= parts ||
    ![
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
      "text/csv",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
      "sheet",
    ].includes(mime) ||
    !/^[a-f0-9]{64}$/.test(digest || "") ||
    typeof data !== "string" ||
    data.length > 540_000 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(data)
  )
    fail(400, "invalid_file");
  await ensureWorkspace();
  if (
    !(await one(
      "select 1 from workspaces where account_id=$1 and project_key=$2",
      [account, key],
    ))
  )
    fail(404, "not_found");
  const bytes = Buffer.from(data, "base64");
  const params = [account, key, file, part, parts, mime, bytes, digest];
  await tx(async (t) => {
    const inserted = await t.one(
      `insert into workspace_files(account_id,project_key,file_id,part,parts,mime,data,digest)
      values($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing returning 1`,
      params,
    );
    if (inserted) return;
    const row = await t.one(
      `select parts=$5 and mime=$6 and data=$7 and digest=$8 as matches
        from workspace_files where account_id=$1 and project_key=$2 and file_id=$3 and part=$4`,
      params,
    );
    if (!row?.matches) fail(409, "file_changed", "Tệp cùng mã đã có nội dung khác.");
  });
  return { ok: true };
}
async function fileData(account, project, file) {
  const rows = await q(
    "select part,parts,mime,data,digest from workspace_files where account_id=$1 and project_key=$2 and file_id=$3 order by part",
    [account, project, file],
  );
  if (
    !rows.length ||
    rows.length !== rows[0].parts ||
    rows.some(
      (r, i) =>
        r.part !== i ||
        r.parts !== rows.length ||
        r.digest !== rows[0].digest ||
        r.mime !== rows[0].mime,
    )
  )
    fail(409, "file_incomplete", "Tệp đang được đồng bộ.");
  const data = Buffer.concat(rows.map((r) => Buffer.from(r.data)));
  if (
    data.length > 15 * 1024 * 1024 ||
    crypto.createHash("sha256").update(data).digest("hex") !== rows[0].digest
  )
    fail(409, "file_incomplete", "Nội dung tệp chưa khớp.");
  return {
    raw: data,
    type: rows[0].mime,
    cache: "private, no-store",
    parts: rows.length,
    digest: rows[0].digest,
  };
}
export async function fileLink(ctx, project, file, body = {}) {
  const account = owner(ctx);
  await ensureWorkspace();
  keyOf(project);
  keyOf(file);
  const verified = await fileData(account, project, file);
  const metadata = { parts: verified.parts, mime: verified.type, digest: verified.digest };
  if (body.verifyOnly === true) return metadata;
  const access = token();
  await q(
    `insert into workspace_links(digest,account_id,project_key,file_id,expires_at) values($1,$2,$3,$4,now()+interval '5 minutes')`,
    [sha(access), account, project, file],
  );
  return {
    url: `/api/v1/workspace-files/${project}/${file}?access=${access}`,
    expiresIn: 300,
    ...metadata,
  };
}
export async function download(ctx, project, file, query) {
  await ensureWorkspace();
  keyOf(project);
  keyOf(file);
  const link =
    query.access &&
    (await one(
      "select account_id from workspace_links where digest=$1 and project_key=$2 and file_id=$3 and expires_at>now()",
      [sha(query.access), project, file],
    ));
  const account = link?.account_id || owner(ctx);
  if (query.part != null) {
    const part = Number(query.part);
    if (!Number.isInteger(part) || part < 0 || part >= 40)
      fail(400, "invalid_part");
    const row = await one(
      "select data,mime from workspace_files where account_id=$1 and project_key=$2 and file_id=$3 and part=$4",
      [account, project, file, part],
    );
    if (!row) fail(404, "not_found");
    return {
      raw: Buffer.from(row.data),
      type: row.mime,
      cache: "private, no-store",
    };
  }
  return fileData(account, project, file);
}
export async function preferences(ctx, body) {
  const account = owner(ctx);
  await ensureWorkspace();
  if (body) {
    if (
      !Number.isInteger(body.revision) ||
      body.revision < 0 ||
      !Array.isArray(body.preferences) ||
      body.preferences.length > 100 ||
      body.preferences.some(
        (p) =>
          !p ||
          !/^[\w-]{1,100}$/.test(p.id || "") ||
          ["__proto__", "constructor", "prototype"].includes(p.id) ||
          typeof p.text !== "string" ||
          p.text.length > 1500,
      )
    )
      fail(400, "invalid_preferences");
    return tx(async (t) => {
      const created = await t.one(
        `insert into personal_preferences(account_id,preferences) values($1,$2::jsonb) on conflict do nothing returning revision,preferences`,
        [account, json(body.preferences)],
      );
      if (created) {
        if (body.revision !== 0) fail(409, "revision_conflict");
        return created;
      }
      const row = await t.one(
        `update personal_preferences set preferences=$2::jsonb,revision=revision+1 where account_id=$1 and revision=$3 returning revision,preferences`,
        [account, json(body.preferences), body.revision],
      );
      if (!row) fail(409, "revision_conflict");
      return row;
    });
  }
  return (
    (await one(
      "select revision,preferences from personal_preferences where account_id=$1",
      [account],
    )) || { revision: 0, preferences: [] }
  );
}
