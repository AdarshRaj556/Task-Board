import "dotenv/config";
import bcrypt from "bcrypt";
import { prisma } from "./src/prisma";

// Demo data: run with `npm run seed`. Every demo user has the password below.
const PASSWORD = "Demo@1234";

async function makeUser(email: string, firstName: string, lastName: string, role: "ADMIN" | "USER") {
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      firstName,
      lastName,
      role,
      password: await bcrypt.hash(PASSWORD, 10),
      avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${firstName}`,
    },
  });
}

async function main() {
  const admin = await makeUser("admin@demo.com", "Asha", "Admin", "ADMIN");
  const dev = await makeUser("dev@demo.com", "Dev", "Patel", "USER");
  const viewer = await makeUser("viewer@demo.com", "Vik", "Viewer", "USER");

  const project = await prisma.project.upsert({
    where: { name: "Website Redesign" },
    update: {},
    create: { name: "Website Redesign", description: "New landing page and customer dashboard." },
  });

  const members = [
    { user: admin, role: "GLOBAL_ADMIN" as const },
    { user: dev, role: "MEMBER" as const },
    { user: viewer, role: "PROJECT_VIEWER" as const },
  ];
  for (const m of members) {
    await prisma.projectMember.upsert({
      where: { userId_projectId: { userId: m.user.id, projectId: project.id } },
      update: {},
      create: { userId: m.user.id, projectId: project.id, role: m.role },
    });
  }

  const already = await prisma.board.count({ where: { projectId: project.id } });
  if (already === 0) {
    const board = await prisma.board.create({
      data: {
        name: "Sprint 1",
        projectId: project.id,
        columns: {
          create: [
            { name: "To Do", order: 1, wipLimit: 10 },
            { name: "In Progress", order: 2, wipLimit: 3 },
            { name: "Review", order: 3, wipLimit: 3 },
            { name: "Done", order: 4, wipLimit: 100, isFinal: true },
          ],
        },
      },
      include: { columns: { orderBy: { order: "asc" } } },
    });
    const [todo, doing, review, done] = board.columns;

    const issues = [
      { column: todo, title: "Design the landing page", type: "STORY", priority: "MEDIUM", assignee: dev },
      { column: todo, title: "Write API documentation", type: "TASK", priority: "LOW", assignee: null },
      { column: doing, title: "Fix login redirect", type: "BUG", priority: "CRITICAL", assignee: dev },
      { column: review, title: "Set up CI pipeline", type: "TASK", priority: "HIGH", assignee: admin },
      { column: done, title: "Create project repository", type: "TASK", priority: "LOW", assignee: admin },
    ] as const;

    const orderInColumn: Record<string, number> = {};
    for (const i of issues) {
      const order = orderInColumn[i.column.id] ?? 0;
      orderInColumn[i.column.id] = order + 1;
      await prisma.issue.create({
        data: {
          title: i.title,
          description: "",
          type: i.type,
          priority: i.priority,
          order,
          columnId: i.column.id,
          boardId: board.id,
          reporterId: admin.id,
          assigneeId: i.assignee?.id,
        },
      });
    }
  }

  console.log("Seeded. Log in with admin@demo.com, dev@demo.com or viewer@demo.com, password:", PASSWORD);
}

main()
  .catch(err => { console.error(err); process.exit(1); })
  .finally(() => prisma.$disconnect());
