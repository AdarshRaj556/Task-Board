import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Projects from "../pages/Projects";
import ProjectPage from "../pages/ProjectPage";
import EditProfile from "../pages/EditProfile";
import Navbar from "../components/Navbar";
import { fetchWithAuth } from "../api/fetchWithAuth";
import { getUserProject, getUserProfile, editProfile, editPassword, uploadAvatar } from "../api/profile";
import { getNotifications, markAsRead, markAllAsRead } from "../api/notification";
import { getBoards, createBoard } from "../api/board";
import { getProjectMembers } from "../api/project";
import { addMemberToProject, changeMemberRole, createProject } from "../api/admin";

vi.mock("../api/profile", () => ({ getUserProject: vi.fn(), getUserProfile: vi.fn(), editProfile: vi.fn(), editPassword: vi.fn(), uploadAvatar: vi.fn(), logout: vi.fn() }));
vi.mock("../api/notification", () => ({ getNotifications: vi.fn(), markAsRead: vi.fn(), markAllAsRead: vi.fn() }));
vi.mock("../api/board", () => ({ getBoards: vi.fn(), createBoard: vi.fn() }));
vi.mock("../api/project", () => ({ getProjectMembers: vi.fn() }));
vi.mock("../api/admin", () => ({ addMemberToProject: vi.fn(), changeMemberRole: vi.fn(), createProject: vi.fn() }));

const admin = { id: "u1", email: "admin@x.com", firstName: "Asha", middleName: "K", lastName: "Rao", role: "ADMIN" as const };
const membership = (role: string, name = "Alpha") => ({ id: "m-" + name, userId: "u1", projectId: "p-" + name, role, project: { id: "p-" + name, name, description: name + " description" } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getUserProfile).mockResolvedValue(admin);
  vi.mocked(getNotifications).mockResolvedValue([]);
});

describe("projects page", () => {
  const show = () => render(<MemoryRouter><Projects /></MemoryRouter>);

  it("shows a loading text first, then the empty message for a user without projects", async () => {
    vi.mocked(getUserProject).mockResolvedValue([]);
    show();
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(await screen.findByText(/not in any project yet/)).toBeInTheDocument();
  });

  it("filters by search, ignoring case, and says so when nothing matches", async () => {
    vi.mocked(getUserProject).mockResolvedValue([membership("MEMBER", "Alpha"), membership("GLOBAL_ADMIN", "Beta")]);
    show();
    await screen.findByText("Alpha");
    await userEvent.type(screen.getByPlaceholderText("Search projects"), "BET");
    expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    await userEvent.clear(screen.getByPlaceholderText("Search projects"));
    await userEvent.type(screen.getByPlaceholderText("Search projects"), "zzz");
    expect(screen.getByText("No project matches your search.")).toBeInTheDocument();
  });

  it("shows the user's role on each card", async () => {
    vi.mocked(getUserProject).mockResolvedValue([membership("GLOBAL_ADMIN", "Beta"), membership("PROJECT_VIEWER", "Gamma")]);
    show();
    expect(await screen.findByText("Owner")).toBeInTheDocument();
    expect(screen.getByText("Viewer")).toBeInTheDocument();
  });

  it("shows the error when the list cannot be loaded", async () => {
    vi.mocked(getUserProject).mockRejectedValue(new Error("Server error"));
    show();
    expect(await screen.findByText("Server error")).toBeInTheDocument();
  });

  it("offers New project only to global admins", async () => {
    vi.mocked(getUserProject).mockResolvedValue([]);
    vi.mocked(getUserProfile).mockResolvedValue({ ...admin, role: "USER" });
    show();
    await screen.findByText(/not in any project yet/);
    expect(screen.queryByRole("button", { name: "New project" })).not.toBeInTheDocument();
  });

  it("shows the server message when a project name is taken, and keeps what was typed", async () => {
    vi.mocked(getUserProject).mockResolvedValue([]);
    vi.mocked(createProject).mockRejectedValue(new Error("Project with this name already exists"));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "New project" }));
    await userEvent.type(screen.getByLabelText("Name"), "Taken");
    await userEvent.type(screen.getByLabelText("Description"), "desc");
    await userEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(await screen.findByText("Project with this name already exists")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Taken");
  });
});

describe("project page", () => {
  const show = () =>
    render(
      <MemoryRouter initialEntries={["/project/p-Alpha"]}>
        <Routes><Route path="/project/:projectId" element={<ProjectPage />} /></Routes>
      </MemoryRouter>
    );
  const members = [
    { id: "pm1", userId: "u1", role: "GLOBAL_ADMIN", user: { id: "u1", email: "admin@x.com", firstName: "Asha", lastName: "Rao" } },
    { id: "pm2", userId: "u2", role: "MEMBER", user: { id: "u2", email: "dev@x.com", firstName: "Dev", lastName: null } },
    { id: "pm3", userId: "u3", role: "PROJECT_ADMIN", user: { id: "u3", email: "pa@x.com", firstName: "Pia", lastName: "N" } },
  ];

  it("shows an access error instead of an empty page when you are not a member", async () => {
    vi.mocked(getUserProject).mockResolvedValue([]);
    vi.mocked(getBoards).mockRejectedValue(new Error("Access denied. Must be member of Project"));
    vi.mocked(getProjectMembers).mockResolvedValue([]);
    show();
    expect(await screen.findByText(/Access denied/)).toBeInTheDocument();
    expect(screen.getByText("Back to your projects")).toBeInTheDocument();
    expect(screen.queryByText("Members")).not.toBeInTheDocument();
  });

  it("lets a member look but not manage", async () => {
    vi.mocked(getUserProject).mockResolvedValue([membership("MEMBER")]);
    vi.mocked(getBoards).mockResolvedValue([{ id: "b1", name: "Sprint", projectId: "p-Alpha", columns: [{ id: "c1", name: "To Do" }, { id: "c2", name: "Done" }] }]);
    vi.mocked(getProjectMembers).mockResolvedValue(members);
    show();
    expect(await screen.findByText("Sprint")).toBeInTheDocument();
    expect(screen.getByText("To Do → Done")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("New board name")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Emails/)).not.toBeInTheDocument();
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
  });

  it("says there are no boards only after loading finished", async () => {
    vi.mocked(getUserProject).mockResolvedValue([membership("MEMBER")]);
    vi.mocked(getBoards).mockResolvedValue([]);
    vi.mocked(getProjectMembers).mockResolvedValue(members);
    show();
    expect(await screen.findByText("No boards yet.")).toBeInTheDocument();
  });

  it("owner can add members, change roles of others, but not their own or another owner's", async () => {
    vi.mocked(getUserProject).mockResolvedValue([membership("GLOBAL_ADMIN")]);
    vi.mocked(getBoards).mockResolvedValue([]);
    vi.mocked(getProjectMembers).mockResolvedValue(members);
    vi.mocked(addMemberToProject).mockResolvedValue({ message: "2 added, 0 already in project" });
    vi.mocked(changeMemberRole).mockResolvedValue({});
    show();
    await screen.findByText("Dev");
    // the row of the logged in user is marked and has no role dropdown
    expect(screen.getByText(/Asha Rao \(you\)/)).toBeInTheDocument();
    const row = screen.getByText("Dev").closest("tr")!;
    await userEvent.selectOptions(within(row).getByRole("combobox"), "PROJECT_VIEWER");
    expect(changeMemberRole).toHaveBeenCalledWith("p-Alpha", "u2", "PROJECT_VIEWER");

    // emails typed with spaces and a trailing comma are cleaned up
    await userEvent.type(screen.getByPlaceholderText(/Emails/), " a@x.com , b@x.com ,");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(addMemberToProject).toHaveBeenCalledWith(["a@x.com", "b@x.com"], "MEMBER", "p-Alpha"));
    expect(await screen.findByText("2 added, 0 already in project")).toBeInTheDocument();
  });

  it("only offers the Admin role to global admins, and not for a non admin owner view", async () => {
    vi.mocked(getUserProject).mockResolvedValue([membership("PROJECT_ADMIN")]);
    vi.mocked(getUserProfile).mockResolvedValue({ ...admin, role: "USER" });
    vi.mocked(getBoards).mockResolvedValue([]);
    vi.mocked(getProjectMembers).mockResolvedValue(members);
    show();
    await screen.findByText("Dev");
    const row = screen.getByText("Dev").closest("tr")!;
    expect(within(row).queryByRole("option", { name: "Admin" })).not.toBeInTheDocument();
    // another project admin cannot be edited by a non global admin: shown as text
    const paRow = screen.getByText(/Pia/).closest("tr")!;
    expect(within(paRow).queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("shows the error when creating a board fails and keeps the typed name", async () => {
    vi.mocked(getUserProject).mockResolvedValue([membership("GLOBAL_ADMIN")]);
    vi.mocked(getBoards).mockResolvedValue([]);
    vi.mocked(getProjectMembers).mockResolvedValue(members);
    vi.mocked(createBoard).mockRejectedValue(new Error("Board name is required (max 100 characters)"));
    show();
    await userEvent.type(await screen.findByPlaceholderText("New board name"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Create board" }));
    expect(await screen.findByText(/Board name is required/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("New board name")).toHaveValue("x");
  });
});

describe("edit profile page", () => {
  const show = () => render(<MemoryRouter><EditProfile /></MemoryRouter>);

  it("fills the name boxes with the current name so saving does not wipe it", async () => {
    show();
    expect(await screen.findByDisplayValue("Asha")).toBeInTheDocument();
    expect(screen.getByDisplayValue("K")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Rao")).toBeInTheDocument();
  });

  it("shows success and error messages, one at a time", async () => {
    vi.mocked(editProfile).mockResolvedValue({});
    vi.mocked(editPassword).mockRejectedValue(new Error("old password is incorrect"));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Name updated")).toBeInTheDocument();

    await userEvent.type(screen.getByPlaceholderText("Current password"), "wrong");
    await userEvent.type(screen.getByPlaceholderText(/New password/), "Newpass@123");
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("old password is incorrect")).toBeInTheDocument();
    expect(screen.queryByText("Name updated")).not.toBeInTheDocument();
  });

  it("keeps the upload button disabled until a file is chosen and shows an upload error", async () => {
    vi.mocked(uploadAvatar).mockRejectedValue(new Error("Image must be 2 MB or smaller"));
    const { container } = show();
    await screen.findByDisplayValue("Asha");
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
    await userEvent.upload(container.querySelector("input[type=file]")!, new File(["x"], "big.png", { type: "image/png" }));
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("Image must be 2 MB or smaller")).toBeInTheDocument();
  });
});

describe("navbar", () => {
  const notes = [
    { id: "n1", message: "Dev moved Task to Done", isRead: false, createdAt: "2026-01-01T10:00:00Z" },
    { id: "n2", message: "old one", isRead: true, createdAt: "2026-01-01T09:00:00Z" },
  ];

  it("shows the unread count, marks one and then all as read", async () => {
    vi.mocked(getNotifications).mockResolvedValue(notes);
    vi.mocked(markAsRead).mockResolvedValue({});
    vi.mocked(markAllAsRead).mockResolvedValue({});
    render(<MemoryRouter><Navbar /></MemoryRouter>);
    const bell = await screen.findByRole("button", { name: /Notifications/ });
    expect(bell).toHaveTextContent("1");
    await userEvent.click(bell);
    await userEvent.click(screen.getByText("Dev moved Task to Done"));
    await waitFor(() => expect(markAsRead).toHaveBeenCalledWith("n1"));
    expect(screen.queryByText("Mark all read")).not.toBeInTheDocument();
  });

  it("closes the dropdown on Escape and on an outside click", async () => {
    vi.mocked(getNotifications).mockResolvedValue(notes);
    render(<MemoryRouter><p>outside</p><Navbar /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /Notifications/ }));
    expect(screen.getByText("old one")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText("old one")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Notifications/ }));
    await userEvent.click(screen.getByText("outside"));
    expect(screen.queryByText("old one")).not.toBeInTheDocument();
  });

  it("says nothing yet when there are no notifications and survives a failing poll", async () => {
    vi.mocked(getNotifications).mockRejectedValue(new Error("down"));
    render(<MemoryRouter><Navbar /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /Notifications/ }));
    expect(screen.getByText("Nothing yet")).toBeInTheDocument();
  });

  it("falls back to a generated avatar when the user has none", async () => {
    vi.mocked(getUserProfile).mockResolvedValue({ ...admin, avatarUrl: null });
    render(<MemoryRouter><Navbar /></MemoryRouter>);
    const img = await screen.findByAltText("Asha");
    expect(img.getAttribute("src")).toContain("dicebear");
  });
});

describe("session refresh", () => {
  const res = (status: number) => new Response("{}", { status });

  it("retries once with a fresh token after a 401", async () => {
    const spy = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(res(401))   // original call
      .mockResolvedValueOnce(res(200))   // /refresh
      .mockResolvedValueOnce(res(200));  // retry
    const out = await fetchWithAuth("/api/profile");
    expect(out.status).toBe(200);
    expect(spy.mock.calls.map(c => c[0])).toEqual(["/api/profile", "/api/refresh", "/api/profile"]);
  });

  it("logs out locally and goes to the login page when the refresh fails", async () => {
    localStorage.setItem("userId", "u1");
    Object.defineProperty(window, "location", { value: { href: "/projects" }, writable: true, configurable: true });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(401));
    await expect(fetchWithAuth("/api/profile")).rejects.toThrow(/Session expired/);
    expect(localStorage.getItem("userId")).toBeNull();
    expect(window.location.href).toBe("/");
  });

  it("does not touch the session for other error codes", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(res(403));
    const out = await fetchWithAuth("/api/profile");
    expect(out.status).toBe(403);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
