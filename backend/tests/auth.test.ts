import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { resetDb, createUser, PASSWORD } from "./helpers";

beforeAll(resetDb);

const goodSignup = { firstName: "Rita", email: "rita@test.com", password: PASSWORD };

describe("signup", () => {
  it("creates a user and hides secrets", async () => {
    const res = await request(app).post("/signup").send(goodSignup);
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe("rita@test.com");
    expect(res.body.user.password).toBeUndefined();
    expect(res.body.user.refreshToken).toBeUndefined();
  });

  it("does not let a new user pick the ADMIN role", async () => {
    const res = await request(app).post("/signup").send({ ...goodSignup, email: "sneaky@test.com", role: "ADMIN" });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("USER");
  });

  it("rejects a duplicate email", async () => {
    const res = await request(app).post("/signup").send(goodSignup);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/exists/i);
  });

  it("rejects weak passwords and short names", async () => {
    const weak = await request(app).post("/signup").send({ ...goodSignup, email: "a@test.com", password: "password" });
    expect(weak.status).toBe(400);
    const short = await request(app).post("/signup").send({ ...goodSignup, email: "b@test.com", firstName: "R" });
    expect(short.status).toBe(400);
  });

  it("accepts a two letter first name", async () => {
    const res = await request(app).post("/signup").send({ ...goodSignup, email: "al@test.com", firstName: "Al" });
    expect(res.status).toBe(201);
  });
});

describe("login and sessions", () => {
  it("rejects a wrong password", async () => {
    const res = await request(app).post("/login").send({ email: "rita@test.com", password: "Wrong@1234" });
    expect(res.status).toBe(401);
  });

  it("logs in, returns the profile, refreshes and logs out", async () => {
    const agent = request.agent(app);
    const login = await agent.post("/login").send({ email: "rita@test.com", password: PASSWORD });
    expect(login.status).toBe(200);
    const cookies = (login.headers["set-cookie"] as unknown as string[]).join(";");
    expect(cookies).toContain("token=");
    expect(cookies).toContain("refreshToken=");

    const profile = await agent.get("/profile");
    expect(profile.status).toBe(200);
    expect(profile.body.user.email).toBe("rita@test.com");

    expect((await agent.post("/refresh")).status).toBe(200);
    expect((await agent.post("/logout")).status).toBe(200);
  });

  it("blocks protected routes without a cookie", async () => {
    const res = await request(app).get("/profile");
    expect(res.status).toBe(401);
  });

  it("rejects a refresh token after logout", async () => {
    const agent = request.agent(app);
    const login = await agent.post("/login").send({ email: "rita@test.com", password: PASSWORD });
    const refreshCookie = (login.headers["set-cookie"] as unknown as string[]).find(c => c.startsWith("refreshToken="))!.split(";")[0];
    await agent.post("/logout");
    const res = await request(app).post("/refresh").set("Cookie", refreshCookie);
    expect(res.status).toBe(401);
  });
});

describe("profile", () => {
  it("edits the name but not other fields", async () => {
    const { agent } = await createUser("Pat");
    const ok = await agent.patch("/profile/edit").send({ firstName: "Patricia", lastName: "Lee" });
    expect(ok.status).toBe(200);
    expect((await agent.get("/profile")).body.user.firstName).toBe("Patricia");

    const bad = await agent.patch("/profile/edit").send({ role: "ADMIN" });
    expect(bad.status).toBe(403);
  });

  it("changes the password only with the right old one", async () => {
    const { agent, email } = await createUser("Pw");
    expect((await agent.patch("/profile/password").send({ oldPassword: "nope", newPassword: "New@12345" })).status).toBe(400);
    expect((await agent.patch("/profile/password").send({ oldPassword: PASSWORD, newPassword: "New@12345" })).status).toBe(200);
    expect((await request(app).post("/login").send({ email, password: "New@12345" })).status).toBe(200);
  });
});
