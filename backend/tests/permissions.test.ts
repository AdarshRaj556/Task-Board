import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, createUser, createWorld, addToProject } from "./helpers";

beforeAll(resetDb);

describe("projects and members", () => {
  it("only global admins can create projects, and the creator becomes owner", async () => {
    const normal = await createUser("Normal");
    const admin = await createUser("Boss", "ADMIN");
    expect((await normal.agent.post("/admin/createProject").send({ name: "X", description: "d" })).status).toBe(403);

    const ok = await admin.agent.post("/admin/createProject").send({ name: "Unique One", description: "d" });
    expect(ok.status).toBe(201);
    const mine = await admin.agent.get("/profile/projects");
    expect(mine.body.data.find((m: any) => m.projectId === ok.body.project.id).role).toBe("GLOBAL_ADMIN");

    const dup = await admin.agent.post("/admin/createProject").send({ name: "Unique One", description: "d" });
    expect(dup.status).toBe(400);
  });

  it("adds members by email and reports repeats", async () => {
    const w = await createWorld();
    const extra = await createUser("Extra");
    const url = `/admin/project/addMember/${w.projectId}/MEMBER`;
    const first = await w.owner.agent.post(url).send({ emails: [extra.email] });
    expect(first.status).toBe(201);
    expect(first.body.added).toBe(1);
    const again = await w.owner.agent.post(url).send({ emails: [extra.email] });
    expect(again.body.added).toBe(0);
    expect(again.body.message).toMatch(/already/);
  });

  it("rejects bad roles, unknown emails and unauthorised callers", async () => {
    const w = await createWorld();
    const extra = await createUser("Extra");
    const base = `/admin/project/addMember/${w.projectId}`;
    expect((await w.owner.agent.post(`${base}/GLOBAL_ADMIN`).send({ emails: [extra.email] })).status).toBe(400);
    expect((await w.owner.agent.post(`${base}/BANANA`).send({ emails: [extra.email] })).status).toBe(400);
    expect((await w.owner.agent.post(`${base}/MEMBER`).send({ emails: ["ghost@test.com"] })).status).toBe(404);
    expect((await w.member.agent.post(`${base}/MEMBER`).send({ emails: [extra.email] })).status).toBe(403);
    expect((await w.outsider.agent.post(`${base}/MEMBER`).send({ emails: [extra.email] })).status).toBe(403);
  });

  it("only a global admin can hand out PROJECT_ADMIN", async () => {
    const w = await createWorld();
    const extra = await createUser("Extra");
    const url = `/admin/project/addMember/${w.projectId}/PROJECT_ADMIN`;
    expect((await w.admin.agent.post(url).send({ emails: [extra.email] })).status).toBe(400);
    expect((await w.owner.agent.post(url).send({ emails: [extra.email] })).status).toBe(201);
  });

  it("changes roles but protects the owner", async () => {
    const w = await createWorld();
    const url = (userId: string, role: string) => `/admin/assignRole/${w.projectId}/${userId}/${role}`;
    expect((await w.admin.agent.patch(url(w.member.user.id, "PROJECT_VIEWER"))).status).toBe(200);
    expect((await w.admin.agent.patch(url(w.owner.user.id, "MEMBER"))).status).toBe(403);
    expect((await w.admin.agent.patch(url(w.member.user.id, "GLOBAL_ADMIN"))).status).toBe(400);
    expect((await w.member.agent.patch(url(w.viewer.user.id, "MEMBER"))).status).toBe(403);
  });

  it("lists every member including the caller", async () => {
    const w = await createWorld();
    const res = await w.member.agent.get(`/project/allMember/${w.projectId}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(4);
    expect(res.body.data.some((m: any) => m.userId === w.member.user.id)).toBe(true);
    expect((await w.outsider.agent.get(`/project/allMember/${w.projectId}`)).status).toBe(404);
  });
});

describe("boards and columns", () => {
  it("lets the owner and project admins create boards, but not members or viewers", async () => {
    const w = await createWorld();
    const url = `/project/board/createBoard/${w.projectId}`;
    expect((await w.owner.agent.post(url).send({ name: "A" })).status).toBe(201);
    expect((await w.admin.agent.post(url).send({ name: "B" })).status).toBe(201);
    expect((await w.member.agent.post(url).send({ name: "C" })).status).toBe(403);
    expect((await w.viewer.agent.post(url).send({ name: "D" })).status).toBe(403);
  });

  it("creates four default columns in order", async () => {
    const w = await createWorld();
    expect(w.columns.map(c => c.name)).toEqual(["To Do", "In Progress", "Review", "Done"]);
    expect(w.columns.map(c => c.order)).toEqual([1, 2, 3, 4]);
  });

  it("hides boards from people outside the project", async () => {
    const w = await createWorld();
    expect((await w.outsider.agent.get(`/project/board/boards/${w.projectId}`)).status).toBe(403);
    expect((await w.outsider.agent.get(`/project/board/${w.projectId}/${w.boardId}`)).status).toBe(403);
    expect((await w.viewer.agent.get(`/project/board/${w.projectId}/${w.boardId}`)).status).toBe(200);
  });

  it("does not serve a board through another project's url", async () => {
    const a = await createWorld();
    const b = await createWorld();
    const res = await a.owner.agent.get(`/project/board/${a.projectId}/${b.boardId}`);
    expect(res.status).toBe(404);
  });

  it("adds, renames and deletes columns and keeps the order numbers tight", async () => {
    const w = await createWorld();
    const base = `/project/board/column/${w.projectId}`;
    const added = await w.owner.agent.post(`${base}/${w.boardId}`).send({ name: "QA", wipLimit: 2 });
    expect(added.status).toBe(201);
    expect(added.body.data.order).toBe(5);

    const renamed = await w.owner.agent.patch(`${base}/${added.body.data.id}`).send({ name: "Testing" });
    expect(renamed.body.data.name).toBe("Testing");

    await w.owner.agent.delete(`${base}/${w.boardId}/${w.columns[1].id}`);
    const board = await w.owner.agent.get(`/project/board/${w.projectId}/${w.boardId}`);
    expect(board.body.data.columns.map((c: any) => c.order)).toEqual([1, 2, 3, 4]);
  });

  it("refuses to touch a column of another project", async () => {
    const a = await createWorld();
    const b = await createWorld();
    const res = await a.owner.agent.patch(`/project/board/column/${a.projectId}/${b.columns[0].id}`).send({ name: "hack" });
    expect(res.status).toBe(404);
  });

  it("works for someone added later as a member", async () => {
    const w = await createWorld();
    const late = await createUser("Late");
    expect((await late.agent.get(`/project/board/${w.projectId}/${w.boardId}`)).status).toBe(403);
    await addToProject(w.projectId, late.user.id, "MEMBER");
    expect((await late.agent.get(`/project/board/${w.projectId}/${w.boardId}`)).status).toBe(200);
  });
});
