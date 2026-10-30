import request from "supertest";
import bcrypt from "bcrypt";
import { app } from "../src/app";
import { prisma } from "../src/prisma";

export const PASSWORD = "Test@1234";
let counter = 0;

// wipes every table so each test file starts clean
export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification","AuditLog","Comment","Issue","Story","Column","Board","ProjectMember","Project","User" CASCADE'
  );
}

// creates a user directly in the db and returns a logged in agent (keeps cookies)
export async function createUser(name: string, role: "ADMIN" | "USER" = "USER") {
  counter++;
  const email = `${name.toLowerCase()}${counter}@test.com`;
  const user = await prisma.user.create({
    data: { email, firstName: name, role, password: await bcrypt.hash(PASSWORD, 4) },
  });
  const agent = request.agent(app);
  const res = await agent.post("/login").send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error("login failed in test helper: " + res.text);
  return { user, agent, email };
}

export async function addToProject(projectId: string, userId: string, role: "GLOBAL_ADMIN" | "PROJECT_ADMIN" | "MEMBER" | "PROJECT_VIEWER") {
  return prisma.projectMember.create({ data: { projectId, userId, role } });
}

// one project with an owner, an admin, a member and a viewer, plus a board
export async function createWorld() {
  const owner = await createUser("Owner", "ADMIN");
  const admin = await createUser("Padmin");
  const member = await createUser("Member");
  const viewer = await createUser("Viewer");
  const outsider = await createUser("Outsider");

  const created = await owner.agent.post("/admin/createProject").send({ name: "P" + Date.now() + counter, description: "test project" });
  const projectId: string = created.body.project.id;
  await addToProject(projectId, admin.user.id, "PROJECT_ADMIN");
  await addToProject(projectId, member.user.id, "MEMBER");
  await addToProject(projectId, viewer.user.id, "PROJECT_VIEWER");

  const boardRes = await owner.agent.post(`/project/board/createBoard/${projectId}`).send({ name: "Board 1" });
  const board = boardRes.body.data;
  const columns = [...board.columns].sort((a: any, b: any) => a.order - b.order);

  return { owner, admin, member, viewer, outsider, projectId, boardId: board.id as string, columns };
}

export const issueUrl = (projectId: string, boardId: string, columnId: string) =>
  `/project/board/issue/${projectId}/${boardId}/${columnId}/addIssue`;

export const moveUrl = (projectId: string, boardId: string, toColumnId: string, issueId: string) =>
  `/project/board/issue/${projectId}/${boardId}/${toColumnId}/${issueId}/changeColumn`;
