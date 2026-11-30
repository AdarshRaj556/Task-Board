import "dotenv/config";
import autocannon from "autocannon";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/prisma";

// Starts the api on a free port, logs in as the seeded demo admin and hammers a few endpoints.
// Run `npm run seed` first, then `npm run load`.
const SECONDS = Number(process.env.SECONDS || 8);
const CONNECTIONS = Number(process.env.CONNECTIONS || 40);

function run(opts: autocannon.Options): Promise<autocannon.Result> {
  return new Promise((resolve, reject) => {
    autocannon(opts, (err, result) => (err ? reject(err) : resolve(result)));
  });
}

async function main() {
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const url = `http://localhost:${port}`;

  const login = await request(url).post("/login").send({ email: "admin@demo.com", password: "Demo@1234" });
  const cookie = (login.headers["set-cookie"] as unknown as string[]).map(c => c.split(";")[0]).join("; ");

  const project = await prisma.project.findFirstOrThrow({ where: { name: "Website Redesign" } });
  const board = await prisma.board.findFirstOrThrow({ where: { projectId: project.id } });
  const headers = { cookie, "content-type": "application/json" };

  const targets = [
    { name: "GET /profile", path: "/profile" },
    { name: "GET /notifications", path: "/notifications" },
    { name: "GET /project/board/boards/:id", path: `/project/board/boards/${project.id}` },
    { name: "GET board with issues", path: `/project/board/${project.id}/${board.id}` },
  ];

  const rows: string[][] = [];
  for (const t of targets) {
    const r = await run({ url: url + t.path, headers, connections: CONNECTIONS, duration: SECONDS });
    rows.push([t.name, String(Math.round(r.requests.average)), String(r.latency.p50), String(r.latency.p99), String(r.non2xx + r.errors)]);
  }

  // login is slow on purpose (bcrypt), so use fewer connections
  const r = await run({
    url: url + "/login", method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "admin@demo.com", password: "Demo@1234" }),
    connections: 10, duration: SECONDS,
  });
  rows.push(["POST /login (10 conns)", String(Math.round(r.requests.average)), String(r.latency.p50), String(r.latency.p99), String(r.non2xx + r.errors)]);

  console.log(`\n${CONNECTIONS} connections, ${SECONDS}s per endpoint`);
  console.log("endpoint".padEnd(34) + "req/sec".padStart(10) + "p50 ms".padStart(9) + "p99 ms".padStart(9) + "failed".padStart(8));
  for (const [n, a, b, c, d] of rows) console.log(n.padEnd(34) + a.padStart(10) + b.padStart(9) + c.padStart(9) + d.padStart(8));

  server.close();
  await prisma.$disconnect();
}

main().catch(err => { console.error(err); process.exit(1); });
