import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, createWorld, issueUrl, moveUrl } from "./helpers";

beforeAll(resetDb);

type World = Awaited<ReturnType<typeof createWorld>>;

async function newIssue(w: World, columnIndex = 0, title = "Task") {
  const res = await w.member.agent.post(issueUrl(w.projectId, w.boardId, w.columns[columnIndex].id)).send({ title, description: "d" });
  return res.body.data;
}

async function boardColumns(w: World) {
  const res = await w.owner.agent.get(`/project/board/${w.projectId}/${w.boardId}`);
  return res.body.data.columns as { id: string; issues: { id: string; order: number; title: string }[] }[];
}

describe("creating issues", () => {
  it("gives each new issue the next order number", async () => {
    const w = await createWorld();
    const a = await newIssue(w, 0, "A");
    const b = await newIssue(w, 0, "B");
    expect([a.order, b.order]).toEqual([0, 1]);
    expect(a.type).toBe("TASK");
    expect(a.priority).toBe("MEDIUM");
  });

  it("accepts a date only due date", async () => {
    const w = await createWorld();
    const res = await w.member.agent.post(issueUrl(w.projectId, w.boardId, w.columns[0].id)).send({ title: "Due", dueDate: "2027-01-15" });
    expect(res.status).toBe(201);
    expect(res.body.data.dueDate).toContain("2027-01-15");
  });

  it("requires a title", async () => {
    const w = await createWorld();
    const res = await w.member.agent.post(issueUrl(w.projectId, w.boardId, w.columns[0].id)).send({ title: "  " });
    expect(res.status).toBe(400);
  });

  it("blocks viewers and outsiders", async () => {
    const w = await createWorld();
    const url = issueUrl(w.projectId, w.boardId, w.columns[0].id);
    expect((await w.viewer.agent.post(url).send({ title: "x" })).status).toBe(403);
    expect((await w.outsider.agent.post(url).send({ title: "x" })).status).toBe(403);
  });

  it("rejects a column that belongs to a different board", async () => {
    const a = await createWorld();
    const b = await createWorld();
    const res = await a.member.agent.post(issueUrl(a.projectId, a.boardId, b.columns[0].id)).send({ title: "x" });
    expect(res.status).toBe(404);
  });
});

describe("moving issues", () => {
  it("moves between columns, closes the gap and logs the change", async () => {
    const w = await createWorld();
    const a = await newIssue(w, 0, "A");
    const b = await newIssue(w, 0, "B");
    const c = await newIssue(w, 0, "C");

    const res = await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, a.id)).send({ fromColumnId: w.columns[0].id, toOrder: 999 });
    expect(res.status).toBe(200);

    const cols = await boardColumns(w);
    expect(cols[0].issues.map(i => [i.title, i.order])).toEqual([["B", 0], ["C", 1]]);
    expect(cols[1].issues.map(i => [i.title, i.order])).toEqual([["A", 0]]);

    const log = await w.member.agent.get(`/project/board/issue/${w.projectId}/${a.id}/activity`);
    expect(log.body.data[0]).toMatchObject({ type: "STATUS_CHANGED", oldValue: "To Do", newValue: "In Progress" });
    void b; void c;
  });

  it("can insert in the middle of a column", async () => {
    const w = await createWorld();
    const a = await newIssue(w, 0, "A");
    await newIssue(w, 1, "X");
    await newIssue(w, 1, "Y");
    await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, a.id)).send({ fromColumnId: w.columns[0].id, toOrder: 1 });
    const cols = await boardColumns(w);
    expect(cols[1].issues.map(i => [i.title, i.order])).toEqual([["X", 0], ["A", 1], ["Y", 2]]);
  });

  it("puts an issue at the bottom when dropped with a big order number", async () => {
    const w = await createWorld();
    const a = await newIssue(w, 0, "A");
    await newIssue(w, 1, "X");
    await newIssue(w, 1, "Y");
    await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, a.id)).send({ fromColumnId: w.columns[0].id, toOrder: 999 });
    const cols = await boardColumns(w);
    expect(cols[1].issues.map(i => [i.title, i.order])).toEqual([["X", 0], ["Y", 1], ["A", 2]]);
  });

  it("reorders inside one column", async () => {
    const w = await createWorld();
    const a = await newIssue(w, 0, "A");
    await newIssue(w, 0, "B");
    await newIssue(w, 0, "C");
    await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[0].id, a.id)).send({ fromColumnId: w.columns[0].id, toOrder: 2 });
    const cols = await boardColumns(w);
    expect(cols[0].issues.map(i => [i.title, i.order])).toEqual([["B", 0], ["C", 1], ["A", 2]]);
  });

  it("enforces the WIP limit", async () => {
    const w = await createWorld();
    // In Progress allows 5 issues
    for (let i = 0; i < 5; i++) await newIssue(w, 1, "fill" + i);
    const extra = await newIssue(w, 0, "extra");
    const res = await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, extra.id)).send({ fromColumnId: w.columns[0].id, toOrder: 0 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/WIP limit/);
    const cols = await boardColumns(w);
    expect(cols[0].issues).toHaveLength(1);
    expect(cols[1].issues).toHaveLength(5);
  });

  it("rejects a wrong source column and blocks viewers", async () => {
    const w = await createWorld();
    const a = await newIssue(w, 0, "A");
    const wrong = await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[2].id, a.id)).send({ fromColumnId: w.columns[1].id, toOrder: 0 });
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toMatch(/source column/);
    const viewer = await w.viewer.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, a.id)).send({ fromColumnId: w.columns[0].id, toOrder: 0 });
    expect(viewer.status).toBe(403);
  });

  it("notifies the other members when an issue moves", async () => {
    const w = await createWorld();
    const a = await newIssue(w, 0, "Notify me");
    await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, a.id)).send({ fromColumnId: w.columns[0].id, toOrder: 0 });
    const list = await w.owner.agent.get("/notifications");
    expect(list.body.data.some((n: any) => n.type === "TASK_STATUS_CHANGED" && n.message.includes("Notify me"))).toBe(true);
    const mine = await w.member.agent.get("/notifications");
    expect(mine.body.data.some((n: any) => n.type === "TASK_STATUS_CHANGED")).toBe(false);
  });
});

describe("assign, edit, delete", () => {
  it("assigns to another member and to yourself, and notifies", async () => {
    const w = await createWorld();
    const a = await newIssue(w);
    const url = (userId: string) => `/project/board/issue/${w.projectId}/${a.id}/${userId}`;
    expect((await w.member.agent.post(url(w.admin.user.id))).status).toBe(200);
    expect((await w.member.agent.post(url(w.member.user.id))).status).toBe(200);

    const note = await w.admin.agent.get("/notifications");
    expect(note.body.data.some((n: any) => n.type === "TASK_ASSIGNED")).toBe(true);
    const self = await w.member.agent.get("/notifications");
    expect(self.body.data.some((n: any) => n.type === "TASK_ASSIGNED")).toBe(false);

    const log = await w.member.agent.get(`/project/board/issue/${w.projectId}/${a.id}/activity`);
    expect(log.body.data.some((l: any) => l.type === "ASSIGNEE_CHANGED")).toBe(true);
  });

  it("refuses to assign someone outside the project", async () => {
    const w = await createWorld();
    const a = await newIssue(w);
    const res = await w.member.agent.post(`/project/board/issue/${w.projectId}/${a.id}/${w.outsider.user.id}`);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Project Member/);
  });

  it("edits fields and validates them", async () => {
    const w = await createWorld();
    const a = await newIssue(w);
    const url = `/project/board/issue/${w.projectId}/${a.id}/edit`;
    const ok = await w.member.agent.patch(url).send({ title: "New title", priority: "HIGH", dueDate: "2027-03-01" });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ title: "New title", priority: "HIGH" });
    expect((await w.member.agent.patch(url).send({ priority: "URGENT" })).status).toBe(400);
    expect((await w.member.agent.patch(url).send({ title: "" })).status).toBe(400);
    const cleared = await w.member.agent.patch(url).send({ dueDate: null });
    expect(cleared.body.data.dueDate).toBeNull();
    expect((await w.viewer.agent.patch(url).send({ title: "no" })).status).toBe(403);
  });

  it("cannot reach an issue of another project, even as a member somewhere else", async () => {
    const a = await createWorld();
    const b = await createWorld();
    const issue = await newIssue(b);
    const edit = await a.member.agent.patch(`/project/board/issue/${a.projectId}/${issue.id}/edit`).send({ title: "hacked" });
    expect(edit.status).toBe(404);
    const del = await a.member.agent.delete(`/project/board/issue/${a.projectId}/${a.boardId}/${issue.id}`);
    expect(del.status).toBe(404);
    const log = await a.member.agent.get(`/project/board/issue/${a.projectId}/${issue.id}/activity`);
    expect(log.status).toBe(404);
  });

  it("deletes an issue together with its comments and activity", async () => {
    const w = await createWorld();
    const a = await newIssue(w);
    await w.member.agent.post(`/project/board/comment/${w.projectId}/${w.boardId}/${a.id}/comments`).send({ comment: "hello" });
    const res = await w.member.agent.delete(`/project/board/issue/${w.projectId}/${w.boardId}/${a.id}`);
    expect(res.status).toBe(200);
    const cols = await boardColumns(w);
    expect(cols[0].issues).toHaveLength(0);
  });
});
