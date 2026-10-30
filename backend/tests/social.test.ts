import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, createWorld, issueUrl } from "./helpers";

beforeAll(resetDb);

type World = Awaited<ReturnType<typeof createWorld>>;

async function setup() {
  const w = await createWorld();
  const issue = (await w.member.agent.post(issueUrl(w.projectId, w.boardId, w.columns[0].id)).send({ title: "Talk about me" })).body.data;
  const base = `/project/board/comment/${w.projectId}/${w.boardId}/${issue.id}`;
  return { w, issue, base };
}

const post = (w: World, base: string, text: string) => w.member.agent.post(`${base}/comments`).send({ comment: text });

describe("comments", () => {
  it("posts and lists comments in order", async () => {
    const { w, base } = await setup();
    expect((await post(w, base, "first")).status).toBe(200);
    expect((await post(w, base, "second")).status).toBe(200);
    const list = await w.viewer.agent.get(`${base}/comments`);
    expect(list.body.data.map((c: any) => c.comment)).toEqual(["first", "second"]);
    expect(list.body.data[0].user.password).toBeUndefined();
  });

  it("rejects empty comments and blocks viewers from writing", async () => {
    const { w, base } = await setup();
    expect((await post(w, base, "<p> </p>")).status).toBe(400);
    expect((await w.viewer.agent.post(`${base}/comments`).send({ comment: "hi" })).status).toBe(403);
    expect((await w.outsider.agent.get(`${base}/comments`)).status).toBe(403);
  });

  it("lets only the author edit or delete", async () => {
    const { w, base } = await setup();
    await post(w, base, "mine");
    const id = (await w.member.agent.get(`${base}/comments`)).body.data[0].id;

    expect((await w.admin.agent.patch(`${base}/${id}`).send({ comment: "stolen" })).status).toBe(403);
    expect((await w.admin.agent.delete(`${base}/${id}`)).status).toBe(403);

    const edited = await w.member.agent.patch(`${base}/${id}`).send({ comment: "changed" });
    expect(edited.body.data.comment).toBe("changed");
    expect((await w.member.agent.delete(`${base}/${id}`)).status).toBe(200);
    expect((await w.member.agent.get(`${base}/comments`)).body.data).toHaveLength(0);
  });

  it("writes comment edits and deletes to the activity log", async () => {
    const { w, issue, base } = await setup();
    await post(w, base, "original");
    const id = (await w.member.agent.get(`${base}/comments`)).body.data[0].id;
    await w.member.agent.patch(`${base}/${id}`).send({ comment: "edited" });
    await w.member.agent.delete(`${base}/${id}`);
    const log = await w.member.agent.get(`/project/board/issue/${w.projectId}/${issue.id}/activity`);
    expect(log.body.data.map((l: any) => l.type)).toEqual(["COMMENT_ADDED", "COMMENT_EDITED", "COMMENT_DELETED"]);
  });

  it("will not accept a comment id from another issue", async () => {
    const { w, base } = await setup();
    const other = (await w.member.agent.post(issueUrl(w.projectId, w.boardId, w.columns[0].id)).send({ title: "Other" })).body.data;
    await post(w, base, "belongs to first issue");
    const id = (await w.member.agent.get(`${base}/comments`)).body.data[0].id;
    const res = await w.member.agent.patch(`/project/board/comment/${w.projectId}/${w.boardId}/${other.id}/${id}`).send({ comment: "x" });
    expect(res.status).toBe(404);
  });

  it("notifies the reporter, assignee and mentioned users", async () => {
    const { w, issue, base } = await setup();
    // reporter is the member himself, so the assignee gets the comment notice
    await w.member.agent.post(`/project/board/issue/${w.projectId}/${issue.id}/${w.admin.user.id}`);
    await post(w, base, `please look @${w.viewer.email}`);

    const assignee = await w.admin.agent.get("/notifications");
    expect(assignee.body.data.some((n: any) => n.type === "COMMENT_ADDED")).toBe(true);
    const mentioned = await w.viewer.agent.get("/notifications");
    expect(mentioned.body.data.some((n: any) => n.type === "USER_MENTIONED")).toBe(true);
  });
});

describe("notifications", () => {
  it("counts unread, marks one as read, then all", async () => {
    const { w, issue, base } = await setup();
    await w.member.agent.post(`/project/board/issue/${w.projectId}/${issue.id}/${w.admin.user.id}`);
    await post(w, base, "ping");

    const before = (await w.admin.agent.get("/notifications/unread-count")).body.data;
    expect(before).toBe(2);

    const list = (await w.admin.agent.get("/notifications")).body.data;
    await w.admin.agent.patch(`/notifications/${list[0].id}/read`);
    expect((await w.admin.agent.get("/notifications/unread-count")).body.data).toBe(1);

    await w.admin.agent.patch("/notifications/read-all");
    expect((await w.admin.agent.get("/notifications/unread-count")).body.data).toBe(0);
  });

  it("cannot mark somebody else's notification as read", async () => {
    const { w, issue } = await setup();
    await w.member.agent.post(`/project/board/issue/${w.projectId}/${issue.id}/${w.admin.user.id}`);
    const note = (await w.admin.agent.get("/notifications")).body.data[0];
    await w.owner.agent.patch(`/notifications/${note.id}/read`);
    expect((await w.admin.agent.get("/notifications/unread-count")).body.data).toBe(1);
  });
});
