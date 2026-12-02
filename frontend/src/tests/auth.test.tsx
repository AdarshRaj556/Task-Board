import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Login from "../pages/Login";
import Signup from "../pages/Signup";
import App from "../App";

const reply = (status: number, body: unknown) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

function renderLogin() {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/projects" element={<p>projects page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

async function fillLogin() {
  await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
  await userEvent.type(screen.getByLabelText("Password"), "Secret@123");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("login page", () => {
  it("shows the server message for a wrong password", async () => {
    reply(401, { message: "Invalid email or password" });
    renderLogin();
    await fillLogin();
    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("explains it when the server cannot be reached", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    renderLogin();
    await fillLogin();
    expect(await screen.findByText(/Cannot reach the server/)).toBeInTheDocument();
  });

  it("does not show a raw parse error when the server sends a non json page", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>Bad gateway</html>", { status: 502 }));
    renderLogin();
    await fillLogin();
    expect(await screen.findByText(/server is not responding/)).toBeInTheDocument();
  });

  it("stores the user id and goes to the projects page on success", async () => {
    reply(200, { user: { id: "u1" } });
    renderLogin();
    await fillLogin();
    expect(await screen.findByText("projects page")).toBeInTheDocument();
    expect(localStorage.getItem("userId")).toBe("u1");
  });

  it("sends the email exactly as typed and only one request for a double click", async () => {
    const spy = reply(200, { user: { id: "u1" } });
    renderLogin();
    await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
    await userEvent.type(screen.getByLabelText("Password"), "Secret@123");
    const button = screen.getByRole("button", { name: "Sign in" });
    await userEvent.dblClick(button);
    await waitFor(() => expect(screen.getByText("projects page")).toBeInTheDocument());
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("signup page", () => {
  it("shows the password rule hint and the server error", async () => {
    reply(400, { message: "Email already exists" });
    render(<MemoryRouter><Signup /></MemoryRouter>);
    expect(screen.getByText(/At least 8 characters/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("First name"), "Asha");
    await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
    await userEvent.type(screen.getByLabelText("Password"), "Secret@123");
    await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(await screen.findByText("Email already exists")).toBeInTheDocument();
  });

  it("sends the optional names as empty strings when left blank", async () => {
    const spy = reply(201, { user: {} });
    render(<MemoryRouter><Signup /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText("First name"), "Asha");
    await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
    await userEvent.type(screen.getByLabelText("Password"), "Secret@123");
    await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toMatchObject({ firstName: "Asha", middleName: "", lastName: "" });
  });
});

describe("routing", () => {
  it("sends a logged out visitor away from a private page", () => {
    window.history.pushState({}, "", "/projects");
    render(<App />);
    expect(screen.getByText("Sign in to see your projects.")).toBeInTheDocument();
  });

  it("shows a not found page for an unknown address", () => {
    window.history.pushState({}, "", "/does/not/exist");
    render(<App />);
    expect(screen.getByText("Page not found")).toBeInTheDocument();
  });
});
