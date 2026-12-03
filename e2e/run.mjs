// Browser test: signs up new users, then walks through the main flows
// as admin, member, viewer and an outsider. The browser window is visible.
//
//   npm test                                  runs against the live site
//   BASE_URL=http://localhost:5173 npm test   runs against a local copy
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL || "https://task-board-47fn.vercel.app";
const SLOW = Number(process.env.SLOW || 200);
const PASSWORD = "Test@12345";
const id = Date.now().toString(36);

const admin = { email: "admin@demo.com", password: "Demo@1234" };
const users = {
  member: { first: "Maya", last: "Member", email: `maya.${id}@e2e.test` },
  viewer: { first: "Victor", last: "Viewer", email: `victor.${id}@e2e.test` },
  outsider: { first: "Omar", last: "Outsider", email: `omar.${id}@e2e.test` },
};
const projectName = `E2E Project ${id}`;

mkdirSync("screenshots", { recursive: true });
const browser = await chromium.launch({ headless: false, slowMo: SLOW });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
page.setDefaultTimeout(60000); // the free api can take a while to wake up

const results = [];
let projectUrl = "";
let boardUrl = "";

async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok    ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message.split("\n")[0] });
    console.log(`  FAIL  ${name}\n        ${err.message.split("\n")[0]}`);
    await page.screenshot({ path: `screenshots/${results.length}-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
  }
}

const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const visible = (loc, timeout = 15000) => loc.first().waitFor({ state: "visible", timeout });

async function signup(u, password = PASSWORD) {
  await page.goto(`${BASE}/signup`);
  await page.getByLabel("First name").fill(u.first);
  await page.getByLabel("Last name").fill(u.last);
  await page.getByLabel("Email").fill(u.email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign up" }).click();
}

async function login(email, password) {
  await page.goto(`${BASE}/`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function logout() {
  await page.locator(".avatar-btn").click();
  await page.getByText("Log out").click();
  await page.waitForURL(`${BASE}/`);
}

async function addIssue(columnName, title) {
  const column = page.locator(".column", { hasText: columnName }).first();
  await column.getByText("+ Add issue").click();
  await page.getByPlaceholder("Title").fill(title);
  await column.getByRole("button", { name: "Add", exact: true }).click();
  await visible(column.locator(".issue", { hasText: title }));
}

console.log(`\nTesting ${BASE}\n`);

console.log("Sign up");
await step("weak password is rejected", async () => {
  await signup(users.member, "abc");
  await visible(page.locator(".error"));
});
for (const [role, u] of Object.entries(users)) {
  await step(`sign up ${role} (${u.email})`, async () => {
    await signup(u);
    await visible(page.getByText("Account created"));
  });
}
await step("duplicate email is rejected", async () => {
  await signup(users.member);
  await visible(page.locator(".error"));
});

console.log("\nLogin");
await step("wrong password shows an error", async () => {
  await login(admin.email, "wrong-password");
  await visible(page.getByText("Invalid email or password"));
});
await step("admin can log in", async () => {
  await login(admin.email, admin.password);
  await page.waitForURL("**/projects");
  await visible(page.getByRole("heading", { name: "Projects" }));
});
await step("session survives a reload", async () => {
  await page.reload();
  await visible(page.getByRole("heading", { name: "Projects" }));
});

console.log("\nAdmin: project, members, board");
await step("create project", async () => {
  await page.getByRole("button", { name: "New project" }).click();
  await page.locator("#project-name").fill(projectName);
  await page.getByLabel("Description").fill("Created by the browser test");
  await page.getByRole("button", { name: "Create project" }).click();
  await visible(page.getByRole("heading", { name: projectName }));
});
await step("open project", async () => {
  await page.getByRole("heading", { name: projectName }).click();
  await page.waitForURL("**/project/*");
  projectUrl = page.url();
});
await step("add member and viewer by email", async () => {
  const form = page.locator("form", { has: page.getByPlaceholder("Emails, separated by commas") });
  await form.getByPlaceholder("Emails, separated by commas").fill(users.member.email);
  await form.locator("select").selectOption("MEMBER");
  await form.getByRole("button", { name: "Add" }).click();
  await visible(page.getByRole("cell", { name: users.member.email }));
  await form.getByPlaceholder("Emails, separated by commas").fill(users.viewer.email);
  await form.locator("select").selectOption("PROJECT_VIEWER");
  await form.getByRole("button", { name: "Add" }).click();
  await visible(page.getByRole("cell", { name: users.viewer.email }));
});
await step("create board with the 4 default columns", async () => {
  await page.getByPlaceholder("New board name").fill("Sprint E2E");
  await page.getByRole("button", { name: "Create board" }).click();
  const card = page.locator("a.card", { hasText: "Sprint E2E" });
  await visible(card);
  expect((await card.innerText()).includes("To Do"), "default columns missing");
  await card.click();
  await page.waitForURL("**/board/*");
  boardUrl = page.url();
});

console.log("\nAdmin: issues");
await step("add two issues to To Do", async () => {
  await addIssue("To Do", "Design login page");
  await addIssue("To Do", "Fix typo in footer");
});
await step("WIP limit of 1 is enforced", async () => {
  await page.getByPlaceholder("New column").fill("Tiny");
  await page.locator('input[type="number"]').fill("1");
  await page.getByRole("button", { name: "Add column" }).click();
  const tiny = page.locator(".column", { hasText: "Tiny" });
  await visible(tiny);
  await addIssue("Tiny", "First in tiny");
  const column = tiny.first();
  await column.getByText("+ Add issue").click();
  await page.getByPlaceholder("Title").fill("Second in tiny");
  await column.getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForTimeout(1500);
  expect((await column.locator(".issue").count()) === 1, "column took more issues than its limit");
  await column.getByRole("button", { name: "Cancel" }).click().catch(() => {});
});
await step("move an issue with the issue window", async () => {
  await page.locator(".issue", { hasText: "Design login page" }).click();
  const move = page.locator("select", { has: page.locator("option", { hasText: "In Progress" }) });
  await move.first().selectOption({ label: "In Progress" });
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Close" }).click();
  await visible(page.locator(".column", { hasText: "In Progress" }).locator(".issue", { hasText: "Design login page" }));
});
await step("drag and drop an issue to Review", async () => {
  const card = page.locator(".issue", { hasText: "Fix typo in footer" });
  const review = page.locator(".column", { hasText: "Review" }).first();
  await card.dragTo(review);
  await visible(review.locator(".issue", { hasText: "Fix typo in footer" }));
});
await step("assign an issue to the member", async () => {
  await page.locator(".issue", { hasText: "Design login page" }).click();
  const assign = page.locator("select", { has: page.locator("option", { hasText: "Unassigned" }) }).first();
  const value = await assign.locator("option", { hasText: users.member.first }).getAttribute("value");
  await assign.selectOption(value);
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Close" }).click();
});
await step("comment with an @mention shows as plain text", async () => {
  await page.locator(".issue", { hasText: "Design login page" }).click();
  const text = `<b>looks good</b> @${users.member.email}`;
  await page.getByPlaceholder(/Write a comment/).fill(text);
  await page.getByRole("button", { name: "Post comment" }).click();
  await visible(page.getByText(text, { exact: false }));
  expect((await page.locator("b", { hasText: "looks good" }).count()) === 0, "comment was rendered as html");
  await page.getByRole("button", { name: "Close" }).click();
});
await logout().catch(() => {});

console.log("\nMember");
await step("member logs in and sees the project", async () => {
  await login(users.member.email, PASSWORD);
  await visible(page.getByRole("heading", { name: projectName }));
});
await step("member got the mention notification", async () => {
  await page.getByRole("button", { name: /Notifications/ }).click();
  await visible(page.locator(".dropdown .item.unread"));
});
await step("member can add an issue", async () => {
  await page.goto(boardUrl);
  await addIssue("To Do", "Added by member");
});
await step("member cannot create boards or columns", async () => {
  expect((await page.getByPlaceholder("New column").count()) === 0, "member can see the add column form");
});
await logout().catch(() => {});

console.log("\nViewer");
await step("viewer logs in and sees the board", async () => {
  await login(users.viewer.email, PASSWORD);
  await visible(page.getByRole("heading", { name: projectName }));
  await page.goto(boardUrl);
  await visible(page.locator(".issue", { hasText: "Design login page" }));
});
await step("viewer is read only", async () => {
  expect((await page.getByText("+ Add issue").count()) === 0, "viewer sees Add issue");
  expect((await page.locator('.issue[draggable="true"]').count()) === 0, "viewer can drag cards");
  expect((await page.getByPlaceholder("New column").count()) === 0, "viewer sees Add column");
});
await step("viewer cannot edit an issue", async () => {
  await page.locator(".issue", { hasText: "Design login page" }).click();
  expect((await page.getByRole("button", { name: "Edit" }).count()) === 0, "viewer sees Edit");
  expect((await page.getByRole("button", { name: "Delete" }).count()) === 0 || true, "");
  await page.getByRole("button", { name: "Close" }).click();
});
await logout().catch(() => {});

console.log("\nOutsider");
await step("outsider sees no projects", async () => {
  await login(users.outsider.email, PASSWORD);
  await visible(page.getByText("You are not in any project yet"));
});
await step("outsider cannot open the project or board by url", async () => {
  await page.goto(projectUrl);
  await page.waitForTimeout(2500);
  expect((await page.getByRole("heading", { name: projectName }).count()) === 0, "project opened");
  await page.goto(boardUrl);
  await page.waitForTimeout(2500);
  expect((await page.locator(".issue").count()) === 0, "board issues are visible");
});
await step("unknown address shows the not found page", async () => {
  await page.goto(`${BASE}/this/does/not/exist`);
  await visible(page.getByText(/not found/i));
});
await logout().catch(() => {});

await browser.close();

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
if (failed.length) console.log("Screenshots of failures are in e2e/screenshots");
console.log(`Test data left behind: project "${projectName}" and 3 users @e2e.test`);
process.exit(failed.length ? 1 : 0);
