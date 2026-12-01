import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, createWorld, issueUrl, moveUrl } from "./helpers";
import { prisma } from "../src/prisma";

beforeAll(resetDb);

describe("many requests at once", () => {
  it("gives every issue created at the same time its own order number", async () => {
    const w = await createWorld();
    await prisma.column.update({ where: { id: w.columns[0].id }, data: { wipLimit: 100 } });
    const url = issueUrl(w.projectId, w.boardId, w.columns[0].id);
    const results = await Promise.all(
      Array.from({ length: 25 }, (_, i) => w.member.agent.post(url).send({ title: "issue " + i }))
    );
    expect(results.every(r => r.status === 201)).toBe(true);

    const board = await w.owner.agent.get(`/project/board/${w.projectId}/${w.boardId}`);
    const orders = board.body.data.columns[0].issues.map((i: { order: number }) => i.order).sort((a: number, b: number) => a - b);
    expect(orders).toEqual(Array.from({ length: 25 }, (_, i) => i));
  });

  it("never goes over the WIP limit when moves race each other", async () => {
    const w = await createWorld();
    await prisma.column.update({ where: { id: w.columns[0].id }, data: { wipLimit: 100 } });
    const url = issueUrl(w.projectId, w.boardId, w.columns[0].id);
    const issues = [];
    for (let i = 0; i < 12; i++) issues.push((await w.member.agent.post(url).send({ title: "m" + i })).body.data);

    // "In Progress" allows 5
    await Promise.all(
      issues.map(i =>
        w.member.agent.patch(moveUrl(w.projectId, w.boardId, w.columns[1].id, i.id)).send({ fromColumnId: w.columns[0].id, toOrder: 999 })
      )
    );
    const board = await w.owner.agent.get(`/project/board/${w.projectId}/${w.boardId}`);
    const [todo, doing] = board.body.data.columns;
    expect(doing.issues.length).toBeLessThanOrEqual(5);
    expect(todo.issues.length + doing.issues.length).toBe(12);
    const orders = doing.issues.map((i: { order: number }) => i.order).sort((a: number, b: number) => a - b);
    expect(orders).toEqual(orders.map((_: number, idx: number) => idx));
  });

  it("never lets parallel creates push a column over its WIP limit", async () => {
    const w = await createWorld();
    // To Do allows 10
    const url = issueUrl(w.projectId, w.boardId, w.columns[0].id);
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => w.member.agent.post(url).send({ title: "p" + i })));
    expect(results.filter(r => r.status === 201)).toHaveLength(10);
    expect(results.filter(r => r.status === 400)).toHaveLength(20);
    const board = await w.owner.agent.get(`/project/board/${w.projectId}/${w.boardId}`);
    expect(board.body.data.columns[0].issues).toHaveLength(10);
  });
});
