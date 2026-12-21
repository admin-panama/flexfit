import * as S from "./store.js";
import { api, ensureSession, net } from "./api.js";
import { putFile } from "./files.js";
import { hashOf } from "./engines.js";

const handlers = new Map();
const watching = new Map();
// Keep transient image data out of localStorage and workspace sync.
const previews = new Map();
export const renderPreview = job => previews.get(job?.id);
export const registerJobResult = (kind, fn) => handlers.set(kind, fn);
export const applyJobChange = (home, job, label, fn) =>
  S.inTurn(
    home.turns?.find((t) => t.id === job.application.turnId),
    () =>
      S.mutate(
        label,
        { homeId: home.id, via: job.application.via || "button" },
        fn,
      ),
  );
const check = (response) => {
  if (!response.ok)
    throw Object.assign(
      new Error(response.data.message || "Tác vụ chưa hoàn tất."),
      { code: response.data.error || response.status },
    );
  return response.data;
};
export async function launchJob(
  kind,
  input,
  { home = S.home(), application = {}, via = "button" } = {},
) {
  const conversationId=S.conversation(home).id;
  await ensureSession();
  if (!net.me)
    throw Object.assign(new Error("Cần đăng nhập để lưu và theo dõi tác vụ."), {
      code: "login_required",
    });
  const storedInput = JSON.parse(
    JSON.stringify(input, (key, value) =>
      key === "data" && typeof value === "string" ? undefined : value,
    ),
  );
  const job = {
    id: "remote-" + crypto.randomUUID(),
    remoteId: null,
    homeId: home.id,
    kind,
    state: "running",
    at: Date.now(),
    input: storedInput,
    application: {
      ...application,
      conversationId,
      via,
      turnId:
        via === "chat"
          ? home.turns?.findLast((t) => t.state === "running")?.id
          : null,
    },
    inputVersion: hashOf(S.depsFor(kind, home)),
    label:
      kind === "render"
        ? "Đang tạo ảnh 3D…"
        : kind === "edit"
          ? "Đang thử thay đổi trên ảnh…"
          : "Đang đọc hồ sơ…",
  };
  job.remoteId = job.id;
  home.jobs.push(job);
  S.touch("task", home);
  try {
    const accepted = check(
      await api("workspace-jobs", {
        method: "POST",
        body: { id: job.id, projectId: home.id, kind, input },
      }),
    );
    job.remoteId = accepted.id;
    S.touch("task", home);
    const output = await watch(home, job);
    return {
      ...output,
      jobId: job.id,
      resultId: job.resultId,
      jobState: job.state,
    };
  } catch (error) {
    job.state = error.jobState || (job.remoteId ? "interrupted" : "error");
    job.message = error.message;
    S.touch("task", home);
    throw error;
  }
}
export function watch(home, job) {
  if (watching.has(job.id)) return watching.get(job.id);
  const pending = (async () => {
    const deadline = Date.now() + (job.kind === "render" ? 290_000 : 165_000);
    let interval = 1500;
    while (Date.now() < deadline) {
      const response = await api("workspace-jobs/" + job.remoteId + "?compact=1" + (previews.has(job.id) ? "&seenTop=1" : ""), {
        signal: AbortSignal.timeout(8000),
      });
      const transient = !response.ok && (response.status === 0 || response.status === 429 || response.status >= 500);
      const remote = transient ? { state: "running" } : check(response);
      if (job.kind === "render" && remote.stage && (remote.preview || job.stage !== remote.stage)) {
        if (remote.preview) previews.set(job.id, remote.preview);
        job.stage = remote.stage;
        job.label = ({ top: "Đang dựng ảnh cắt mái…", layout: "Đang phân tích bố trí phòng…", rooms: "Đang dựng phối cảnh các phòng…" })[remote.stage];
        S.touch("task", home);
      }
      if (remote.state === "done") {
        if (job.applied) return remote.output;
        const handler = handlers.get(job.kind);
        if (!handler)
          throw new Error(
            "Kết quả đã lưu trên máy chủ, chờ mở công cụ để nhận.",
          );
        const applied = await handler(home, job, remote.output);
        previews.delete(job.id);
        job.applied = true;
        job.state = applied?.stale ? "stale" : "done";
        job.finishedAt = Date.now();
        S.touch("task", home);
        S.pushChat(
          {
            role: "ai",
            text: applied?.stale
              ? job.message
              : job.kind === "render" || job.kind === "edit"
                ? "Đã lưu ảnh kết quả. Bạn có thể mở để xem và sửa tiếp."
                : "Đã lưu kết quả phân tích.",
            resultRoute: job.kind === "edit" ? "rooms" : job.kind,
            resultVariantId: job.resultId,
            turnId: job.application.turnId,
            conversationId:job.application.conversationId,
            cards:
              job.kind === "render" || job.kind === "edit"
                ? [
                    {
                      type: "images",
                      title: applied?.stale
                        ? "Ảnh từ đầu vào trước"
                        : "Ảnh kết quả đã lưu",
                      docIds: home.docs
                        .filter((d) => d.id.startsWith(job.id + "-image-"))
                        .map((d) => d.id),
                      route: job.kind === "edit" ? "rooms" : "render",
                      variantId: job.resultId,
                    },
                  ]
                : [],
          },
          home,
        );
        return remote.output;
      }
      if (remote.state !== "running")
        throw Object.assign(
          new Error(remote.message || "Tác vụ bị gián đoạn."),
          { jobState: remote.state },
        );
      await new Promise((resolve) => setTimeout(resolve, Math.min(interval, Math.max(0, deadline - Date.now()))));
      interval = Math.min(5000, Math.floor(interval * 1.5));
    }
    throw new Error(
      "Tác vụ chưa trả kết quả. Bạn có thể kiểm tra lại bằng mã tác vụ đã lưu.",
    );
  })()
    .catch((error) => {
      job.state = error.jobState === "error" ? "error" : "interrupted";
      job.message = error.message;
      S.touch("task", home);
      throw error;
    })
    .finally(() => watching.delete(job.id));
  watching.set(job.id, pending);
  return pending;
}
const retrying = new Set();
export async function retryJob(id, home = S.home()) {
  if (retrying.has(id)) return;
  retrying.add(id);
  try { return await retryOnce(id, home); }
  finally { retrying.delete(id); }
}
async function retryOnce(id, home) {
  const job = home.jobs.find((j) => j.id === id);
  if (!job || watching.has(job.id)) return;
  const latest = check(await api("workspace-jobs/" + job.remoteId + "?compact=1"));
  if (["done", "running"].includes(latest.state)) {
    job.state = "running";
    S.touch("task", home);
    return watch(home, job);
  }
  const retryId = job.retryId || "remote-" + crypto.randomUUID();
  job.retryId = retryId;
  S.touch("task", home);
  const accepted = check(
    await api("workspace-jobs/" + job.remoteId + "/retry", {
      method: "POST",
      body: { id: retryId },
    }),
  );
  job.remoteId = accepted.id;
  delete job.retryId;
  job.state = "running";
  job.message = "Đang thử lại với đầu vào đã lưu.";
  S.touch("task", home);
  return watch(home, job);
}
export function resumeJobs() {
  for (const h of S.homes())
    for (const job of h.jobs)
      if (
        job.remoteId &&
        !job.applied &&
        ["running", "interrupted"].includes(job.state)
      )
        watch(h, job).catch(() => {});
}
export async function saveJobImages(home, job, output) {
  const images = output.images?.length
    ? output.images
    : [{ kind: "room", image: output.image }];
  const docs = [];
  for (const [index, image] of images.entries()) {
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(image.image || ""))
      throw new Error("Kết quả chưa có ảnh hợp lệ.");
    const id = `${job.id}-image-${index}`;
    const blob = await (await fetch(image.image)).blob();
    await putFile(id, blob);
    if (!home.docs.some((d) => d.id === id))
      home.docs.push({
        id,
        name: job.kind === "edit" ? "Ảnh thử thay đổi.jpg" : "Ảnh 3D.jpg",
        type: blob.type,
        size: blob.size,
        kind: "render",
        at: Date.now(),
      });
    docs.push({ docId: id, kind: image.kind });
  }
  return docs;
}
