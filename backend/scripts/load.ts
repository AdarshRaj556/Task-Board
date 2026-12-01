import "dotenv/config";
import autocannon from "autocannon";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/prisma";

// Starts the api on a free port, logs in as the seeded demo admin and hammers it.
// Run `npm run seed` first, then `npm run load`.
const SECONDS = Number(process.env.SECONDS || 8);

function run(opts: autocannon.Options): Promise<autocannon.Result> {
  return new Promise((resolve, reject) => {
    autocannon(opts, (err: Error | null, result: autocannon.Result) => (err ? reject(err) : resolve(result)));
  });
}

const row = (name: string, conns: number, r: autocannon.Result) =>
  name.padEnd(36) + String(conns).padStart(6) + String(Math.round(r.requests.average)).padStart(10) +
  String(r.latency.p50).padStart(8) + String(r.latency.p99).padStart(8) + String(r.non2xx + r.errors).padStart(8);

const header = () =>
  console.log("endpoint".padEnd(36) + "conns".padStart(6) + "req/sec".padStart(10) + "p50 ms".padStart(8) + "p99 ms".padStart(8) + "failed".padStart(8));

async function main() {
  const server = app.listen(0);
  const url = `http://localhost:${(server.address() as { port: number }).port}`;

  const login = await request(url).post("/login").send({ email: "admin@demo.com", password: "Demo@1234" });
  const cookie = (login.headers["set-cookie"] as unknown as string[]).map(c => c.split(";")[0]).join("; ");
  const headers = { cookie, "content-type": "application/json" };

  const project = await prisma.project.findFirstOrThrow({ where: { name: "Website Redesign" } });
  const board = await prisma.board.findFirstOrThrow({ where: { projectId: project.id }, include: { columns: { orderBy: { order: "asc" } } } });
  const todo = board.columns[0];
  // the write test adds thousands of issues, so lift the WIP limit while it runs
  await prisma.column.update({ where: { id: todo.id }, data: { wipLimit: 1_000_000 } });

  console.log(`\nReads, ${SECONDS}s each`);
  header();
  const reads = [
    { name: "GET /profile", path: "/profile" },
    { name: "GET /notifications", path: "/notifications" },
    { name: "GET boards of a project", path: `/project/board/boards/${project.id}` },
    { name: "GET full board with issues", path: `/project/board/${project.id}/${board.id}` },
  ];
  for (const t of reads) console.log(row(t.name, 40, await run({ url: url + t.path, headers, connections: 40, duration: SECONDS })));

  console.log(`\nThroughput of GET /profile as connections grow`);
  header();
  for (const conns of [10, 50, 100, 200]) {
    console.log(row("GET /profile", conns, await run({ url: url + "/profile", headers, connections: conns, duration: SECONDS })));
  }

  console.log(`\nWrites, ${SECONDS}s each`);
  header();
  const addUrl = `/project/board/issue/${project.id}/${board.id}/${todo.id}/addIssue`;
  const created = await run({
    url: url + addUrl, method: "POST", headers, connections: 20, duration: SECONDS,
    body: JSON.stringify({ title: "load-test issue", description: "created by npm run load" }),
  });
  console.log(row("POST add issue", 20, created));

  const issue = await prisma.issue.findFirstOrThrow({ where: { columnId: todo.id } });
  const commented = await run({
    url: `${url}/project/board/comment/${project.id}/${board.id}/${issue.id}/comments`, method: "POST", headers, connections: 20, duration: SECONDS,
    body: JSON.stringify({ comment: "load test comment" }),
  });
  console.log(row("POST comment", 20, commented));

  const login10 = await run({
    url: url + "/login", method: "POST", headers: { "content-type": "application/json" }, connections: 10, duration: SECONDS,
    body: JSON.stringify({ email: "admin@demo.com", password: "Demo@1234" }),
  });
  console.log(row("POST /login (bcrypt)", 10, login10));

  // the order numbers must still be 0,1,2,... with no gaps or repeats after all those parallel inserts
  const orders = (await prisma.issue.findMany({ where: { columnId: todo.id }, orderBy: { order: "asc" } })).map(i => i.order);
  const ok = orders.every((o, i) => o === i);
  console.log(`\nIssues in To Do after the write test: ${orders.length}, order numbers clean (0..n-1, no duplicates): ${ok ? "YES" : "NO"}`);

  // remove everything the test created
  await prisma.issue.deleteMany({ where: { title: "load-test issue" } });
  await prisma.comment.deleteMany({ where: { comment: "load test comment" } });
  await prisma.notification.deleteMany({ where: { message: { contains: "load" } } });
  await prisma.auditLog.deleteMany({ where: { newValue: "load test comment" } });
  const left = await prisma.issue.findMany({ where: { columnId: todo.id }, orderBy: { order: "asc" } });
  for (const [i, it] of left.entries()) if (it.order !== i) await prisma.issue.update({ where: { id: it.id }, data: { order: i } });

  await prisma.column.update({ where: { id: todo.id }, data: { wipLimit: todo.wipLimit } });
  server.close();
  await prisma.$disconnect();
}

main().catch(err => { console.error(err); process.exit(1); });
