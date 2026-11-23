/** How long a background task may run with no notification before the chat stops showing it as running. */
export const BG_STALE_MS = 3 * 60 * 60 * 1000;

/**
 * A background task's state: "running"; "done", "failed" or "stopped" once its notification came; "stale" when none
 * came and the task started before the agent's process did (a restart or a crash ended it), or BG_STALE_MS ago.
 * `c` is its tool call (c.at: when it started, in epoch seconds; c.end: what its notification said), `meta` the
 * session's (meta.started: when the agent's process started, in epoch seconds).
 */
export function bgState(c, meta, now = Date.now()) {
  if (c.end) return c.end.status === "completed" ? "done" : c.end.status === "failed" || c.end.status === "killed" ? "failed" : "stopped";
  if (c.at && meta?.started && c.at < meta.started - 1) return "stale";
  if (c.at && now - c.at * 1000 > BG_STALE_MS) return "stale";
  return "running";
}

/** How many of a session's background tasks still run. */
export function bgRunning(s, now = Date.now()) {
  let n = 0;
  for (const c of s?.calls?.values?.() ?? []) if (c.bg && bgState(c, s.meta, now) === "running") n++;
  return n;
}

/** Ties a background task's id to the tool call that started it (the reader's B line), so its notification finds it. */
export function noteTask(s, e) {
  s.tasks.set(e.task, e.id);
  const c = s.calls.get(e.id);
  if (!c) return;
  c.bg = c.bg ?? e.bg;
  c.task = e.task;
  if (!c.at && e.at) c.at = e.at;
}

/**
 * A notification (the reader's T line): the tasks it names marked ended, with its status and summary. Whether it is new:
 * Claude Code can log one notification twice (queued, then as a message), which shows once.
 */
export function noteNotice(s, n) {
  const key = JSON.stringify([n.tasks, n.status ?? "", n.summary ?? "", n.event ?? ""]);
  if (s.noticed.has(key)) return false;
  s.noticed.add(key);
  if (!n.status) return true;
  const ids = (n.tasks ?? []).map(task => s.tasks.get(task)).filter(Boolean);
  if (n.tool && !ids.includes(n.tool)) ids.push(n.tool);
  for (const id of ids) {
    const c = s.calls.get(id);
    if (c?.bg) c.end = { status: n.status, summary: n.summary ?? "", at: n.at ?? null };
  }
  return true;
}

/** A notification as one short line: its summary (or a Monitor's event), with the status when it isn't "completed". */
export function noticeText(n) {
  const text = n.event ? `${n.summary ? n.summary.replace(/^Monitor event: /, "") + ": " : ""}${n.event}` : n.summary || "Background task ended";
  return n.status && n.status !== "completed" && !text.toLowerCase().includes(n.status) ? `${text} (${n.status})` : text;
}
