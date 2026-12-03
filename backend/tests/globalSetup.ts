import { execSync } from "child_process";

// make sure the test database has the latest tables before any test runs
export default function setup() {
  const url = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5434/taskboard_test";
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url },
    stdio: "ignore",
  });
}
