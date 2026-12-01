import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { resetDb, createUser, createWorld, issueUrl, moveUrl, PASSWORD } from "./helpers";

beforeAll(resetDb);

type World = Awaited<ReturnType<typeof createWorld>>;
const add = (w: World, body: object, col = 0) => w.member.agent.post(issueUrl(w.projectId, w.boardId, w.columns[col].id)).send(body);

describe("bad input on auth routes", () => {
  it("login with missing fields gives 400, not a crash", async () => {
    expect((await request(app).post("/login").send({})).status).toBe(400);
    expect((await request(app).post("/login").send({ email: "a@b.com" })).status).toBe(400);
    expect((await request(app).post("/login").send({ email: 5, password: 5 })).status).toBe(400);
  });

  it("signup with missing or wrong typed fields gives 400", async () => {
    expect((await request(app).post("/signup").send({})).status).toBe(400);
    expect((await request(app).post("/signup").send({ firstName: "Rita", email: "r@t.com" })).status).toBe(400);
    expect((await request(app).post("/signup").send({ firstName: "Rita", email: "r@t.com", password: 12345678 })).status).toBe(400);
    expect((await request(app).post("/signup").send({ firstName: ["x"], email: "r@t.com", password: PASSWORD })).status).toBe(400);
  });

  it("treats email case and spaces the same on signup and login", async () => {
    const r = await request(app).post("/signup").send({ firstName: "Case", email: "  CaSe@Test.com ", password: PASSWORD });
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe("case@test.com");
    expect((await request(app).post("/signup").send({ firstName: "Case", email: "CASE@test.com", password: PASSWORD })).status).toBe(400);
    expect((await request(app).post("/login").send({ email: "CASE@TEST.COM ", password: PASSWORD })).status).toBe(200);
  });

  it("two signups with the same email at the same time: one wins", async () => {
    const body = { firstName: "Race", email: "race@test.com", password: PASSWORD };
    const results = await Promise.all(Array.from({ length: 8 }, () => request(app).post("/signup").send(body)));
    expect(results.filter(r => r.status === 201)).toHaveLength(1);
    expect(results.filter(r => r.status === 400)).toHaveLength(7);
  });

  it("rejects garbage tokens and tokens of deleted users with 401", async () => {
    expect((await request(app).get("/profile").set("Cookie", "token=abc.def.ghi")).status).toBe(401);
    expect((await request(app).post("/refresh").set("Cookie", "refreshToken=garbage")).status).toBe(401);
    const { user, agent } = await createUser("Gone");
    const { prisma } = await import("../src/prisma");
    await prisma.user.delete({ where: { id: user.id } });
    expect((await agent.get("/profile")).status).toBe(401);
  });

  it("survives a broken cookie header", async () => {
    const res = await request(app).get("/profile").set("Cookie", "token=%E0%A4%A; x");
    expect(res.status).toBe(401);
  });

  it("answers malformed json and unknown routes with json", async () => {
    const bad = await request(app).post("/login").set("Content-Type", "application/json").send("{ not json");
    expect(bad.status).toBe(400);
    expect(bad.body.message).toBeDefined();
    const missing = await request(app).get("/nothing/here");
    expect(missing.status).toBe(404);
    expect(missing.body.message).toBeDefined();
  });
});

describe("profile input", () => {
  it("does not accept blank or non string names", async () => {
    const { agent } = await createUser("Prof");
    expect((await agent.patch("/profile/edit").send({ firstName: "   " })).status).toBe(400);
    expect((await agent.patch("/profile/edit").send({ firstName: { a: 1 } })).status).toBe(400);
    expect((await agent.patch("/profile/edit").send({ firstName: "A" })).status).toBe(400);
  });

  it("applies the same password rules when changing a password", async () => {
    const { agent } = await createUser("Weak");
    const res = await agent.patch("/profile/password").send({ oldPassword: PASSWORD, newPassword: "short" });
    expect(res.status).toBe(400);
  });
});

describe("projects and members input", () => {
  it("rejects blank project names and non array emails", async () => {
    const w = await createWorld();
    expect((await w.owner.agent.post("/admin/createProject").send({ name: "   ", description: "d" })).status).toBe(400);
    expect((await w.owner.agent.post("/admin/createProject").send({ name: "ok" })).status).toBe(400);
    const url = `/admin/project/addMember/${w.projectId}/MEMBER`;
    expect((await w.owner.agent.post(url).send({ emails: "a@b.com" })).status).toBe(400);
    expect((await w.owner.agent.post(url).send({ emails: [1, 2] })).status).toBe(400);
    expect((await w.owner.agent.post(url).send({ emails: [] })).status).toBe(400);
  });

  it("handles a project rename to a name that already exists", async () => {
    const a = await createWorld();
    const b = await createWorld();
    const nameOfB = (await b.owner.agent.get("/profile/projects")).body.data[0].project.name;
    const res = await a.owner.agent.patch(`/project/update/${a.projectId}`).send({ name: nameOfB });
    expect(res.status).toBe(400);
  });

  it("only owner and admins can rename a project", async () => {
    const w = await createWorld();
    expect((await w.member.agent.patch(`/project/update/${w.projectId}`).send({ name: "x" })).status).toBe(403);
    expect((await w.admin.agent.patch(`/project/update/${w.projectId}`).send({ description: "new" })).status).toBe(200);
  });

  it("adds the same user listed twice only once", async () => {
    const w = await createWorld();
    const extra = await createUser("Twice");
    const res = await w.owner.agent.post(`/admin/project/addMember/${w.projectId}/MEMBER`).send({ emails: [extra.email, extra.email.toUpperCase()] });
    expect(res.status).toBe(201);
    const members = await w.owner.agent.get(`/project/allMember/${w.projectId}`);
    expect(members.body.data.filter((m: any) => m.userId === extra.user.id)).toHaveLength(1);
  });
});

describe("boards and columns input", () => {
  it("rejects empty board and column names", async () => {
    const w = await createWorld();
    expect((await w.owner.agent.post(`/project/board/createBoard/${w.projectId}`).send({})).status).toBe(400);
    expect((await w.owner.agent.post(`/project/board/createBoard/${w.projectId}`).send({ name: " " })).status).toBe(400);
    const col = `/project/board/column/${w.projectId}/${w.boardId}`;
    expect((await w.owner.agent.post(col).send({ name: "" })).status).toBe(400);
  });

  it("rejects a duplicate column name instead of crashing", async () => {
    const w = await createWorld();
    const res = await w.owner.agent.post(`/project/board/column/${w.projectId}/${w.boardId}`).send({ name: "To Do", wipLimit: 3 });
    expect(res.status).toBe(400);
    const rename = await w.owner.agent.patch(`/project/board/column/${w.projectId}/${w.columns[1].id}`).send({ name: "To Do" });
    expect(rename.status).toBe(400);
    const blank = await w.owner.agent.patch(`/project/board/column/${w.projectId}/${w.columns[1].id}`).send({ name: "  " });
    expect(blank.status).toBe(400);
  });

  it("falls back to a sensible WIP limit for bad values", async () => {
    const w = await createWorld();
    const base = `/project/board/column/${w.projectId}/${w.boardId}`;
    for (const [i, wip] of [-5, 0, "abc", null].entries()) {
      const res = await w.owner.agent.post(base).send({ name: "c" + i, wipLimit: wip });
      expect(res.status).toBe(201);
      expect(res.body.data.wipLimit).toBe(10);
    }
  });

  it("will not delete the final (Done) column", async () => {
    const w = await createWorld();
    const res = await w.owner.agent.delete(`/project/board/column/${w.projectId}/${w.boardId}/${w.columns[3].id}`);
    expect(res.status).toBe(400);
  });

  it("deleting a column removes its issues and keeps other columns intact", async () => {
    const w = await createWorld();
    await add(w, { title: "gone soon" }, 1);
    await add(w, { title: "stays" }, 0);
    await w.owner.agent.delete(`/project/board/column/${w.projectId}/${w.boardId}/${w.columns[1].id}`);
    const board = (await w.owner.agent.get(`/project/board/${w.projectId}/${w.boardId}`)).body.data;
    expect(board.columns).toHaveLength(3);
    expect(board.columns[0].issues).toHaveLength(1);
  });
});

describe("issue input", () => {
  it("accepts unicode, quotes and html-looking text as plain text", async () => {
    const w = await createWorld();
    const title = `Fix "login" <script>alert(1)</script> ' OR 1=1 -- 日本語 🚀`;
    const res = await add(w, { title, description: "line1\nline2" });
    expect(res.status).toBe(201);
    const board = (await w.owner.agent.get(`/project/board/${w.projectId}/${w.boardId}`)).body.data;
    expect(board.columns[0].issues[0].title).toBe(title);
    expect(board.columns[0].issues[0].description).toBe("line1\nline2");
  });

  it("rejects wrong types, dates and very long text", async () => {
    const w = await createWorld();
    expect((await add(w, { title: 123 })).status).toBe(400);
    expect((await add(w, { title: "x", type: "EPIC" })).status).toBe(400);
    expect((await add(w, { title: "x", priority: "URGENT" })).status).toBe(400);
    expect((await add(w, { title: "x", dueDate: "not a date" })).status).toBe(400);
    expect((await add(w, { title: "x".repeat(201) })).status).toBe(400);
    expect((await add(w, { title: "x", description: "y".repeat(5001) })).status).toBe(400);
    expect((await add(w, { title: "x".repeat(200) })).status).toBe(201);
  });

  it("edit rejects a bad due date and a too long title", async () => {
    const w = await createWorld();
    const issue = (await add(w, { title: "e" })).body.data;
    const url = `/project/board/issue/${w.projectId}/${issue.id}/edit`;
    expect((await w.member.agent.patch(url).send({ dueDate: "nope" })).status).toBe(400);
    expect((await w.member.agent.patch(url).send({ title: "x".repeat(201) })).status).toBe(400);
  });

  it("WIP limit: the last free slot works, the next one is refused", async () => {
    const w = await createWorld();
    // In Progress has room for 5
    for (let i = 0; i < 4; i++) await add(w, { title: "f" + i }, 1);
    const a = (await add(w, { title: "fits" })).body.data;
    const b = (await add(w, { title: "too many" })).body.data;
    const go = (id: string) => w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, id)).send({ fromColumnId: w.columns[0].id, toOrder: 0 });
    expect((await go(a.id)).status).toBe(200);
    expect((await go(b.id)).status).toBe(400);
  });

  it("refuses to create an issue in a column that is already full", async () => {
    const w = await createWorld();
    for (let i = 0; i < 10; i++) expect((await add(w, { title: "n" + i })).status).toBe(201);
    const res = await add(w, { title: "one too many" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/WIP limit/);
    expect((await add(w, { title: "other column is fine" }, 1)).status).toBe(201);
  });

  it("move with a missing, negative or text order does not crash", async () => {
    const w = await createWorld();
    const a = (await add(w, { title: "a" })).body.data;
    const url = moveUrl(w.projectId, w.boardId, w.columns[1].id, a.id);
    expect((await w.member.agent.patch(url).send({ fromColumnId: w.columns[0].id, toOrder: "abc" })).status).toBe(400);
    expect((await w.member.agent.patch(url).send({ fromColumnId: w.columns[0].id })).status).toBe(400);
    expect((await w.member.agent.patch(url).send({ fromColumnId: w.columns[0].id, toOrder: -4 })).status).toBe(200);
  });

  it("moving to the column it is already in changes nothing", async () => {
    const w = await createWorld();
    const a = (await add(w, { title: "a" })).body.data;
    await add(w, { title: "b" });
    const res = await w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[0].id, a.id)).send({ fromColumnId: w.columns[0].id, toOrder: 0 });
    expect(res.status).toBe(200);
    const log = await w.member.agent.get(`/project/board/issue/${w.projectId}/${a.id}/activity`);
    expect(log.body.data).toHaveLength(0);
  });

  it("deleting an issue twice, or an unknown issue, gives 404", async () => {
    const w = await createWorld();
    const a = (await add(w, { title: "a" })).body.data;
    const url = `/project/board/issue/${w.projectId}/${w.boardId}/${a.id}`;
    expect((await w.member.agent.delete(url)).status).toBe(200);
    expect((await w.member.agent.delete(url)).status).toBe(404);
    expect((await w.member.agent.get(`/project/board/issue/${w.projectId}/not-a-real-id/activity`)).status).toBe(404);
  });

  it("logs the first assignment too, and nothing when assigning the same person again", async () => {
    const w = await createWorld();
    const a = (await add(w, { title: "a" })).body.data;
    const url = `/project/board/issue/${w.projectId}/${a.id}/${w.admin.user.id}`;
    await w.member.agent.post(url);
    await w.member.agent.post(url);
    const log = (await w.member.agent.get(`/project/board/issue/${w.projectId}/${a.id}/activity`)).body.data;
    expect(log.filter((l: any) => l.type === "ASSIGNEE_CHANGED")).toHaveLength(1);
    const notes = (await w.admin.agent.get("/notifications")).body.data.filter((n: any) => n.type === "TASK_ASSIGNED");
    expect(notes).toHaveLength(1);
  });

  it("assigning an unknown user id gives 400", async () => {
    const w = await createWorld();
    const a = (await add(w, { title: "a" })).body.data;
    expect((await w.member.agent.post(`/project/board/issue/${w.projectId}/${a.id}/nobody`)).status).toBe(400);
  });
});

describe("comment input", () => {
  async function setup() {
    const w = await createWorld();
    const issue = (await add(w, { title: "c" })).body.data;
    return { w, base: `/project/board/comment/${w.projectId}/${w.boardId}/${issue.id}` };
  }

  it("rejects non string and oversized comments", async () => {
    const { w, base } = await setup();
    expect((await w.member.agent.post(`${base}/comments`).send({ comment: 42 })).status).toBe(400);
    expect((await w.member.agent.post(`${base}/comments`).send({})).status).toBe(400);
    expect((await w.member.agent.post(`${base}/comments`).send({ comment: "x".repeat(5001) })).status).toBe(400);
  });

  it("only notifies mentioned people who are in the project, once, and never yourself", async () => {
    const { w, base } = await setup();
    await w.member.agent.post(`${base}/comments`).send({
      comment: `@${w.viewer.email} @${w.viewer.email} @${w.member.email} @${w.outsider.email} @nobody@nowhere.com`,
    });
    const viewer = (await w.viewer.agent.get("/notifications")).body.data.filter((n: any) => n.type === "USER_MENTIONED");
    expect(viewer).toHaveLength(1);
    expect((await w.outsider.agent.get("/notifications")).body.data).toHaveLength(0);
    const self = (await w.member.agent.get("/notifications")).body.data.filter((n: any) => n.type === "USER_MENTIONED");
    expect(self).toHaveLength(0);
  });

  it("editing a comment to empty text is refused", async () => {
    const { w, base } = await setup();
    await w.member.agent.post(`${base}/comments`).send({ comment: "hi" });
    const id = (await w.member.agent.get(`${base}/comments`)).body.data[0].id;
    expect((await w.member.agent.patch(`${base}/${id}`).send({ comment: "   " })).status).toBe(400);
  });
});

describe("access with odd ids", () => {
  it("random ids give 403 or 404, never 500", async () => {
    const w = await createWorld();
    const odd = ["x", "00000000-0000-0000-0000-000000000000", "' OR '1'='1", "%00"];
    for (const id of odd) {
      for (const path of [`/project/board/boards/${id}`, `/project/board/${id}/${id}`, `/project/allMember/${id}`]) {
        const res = await w.owner.agent.get(path);
        expect([400, 403, 404]).toContain(res.status);
      }
    }
  });
});
