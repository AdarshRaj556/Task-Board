import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import BoardPage from "../pages/BoardPage";
import IssueModal from "../pages/IssueModal";
import type { Board, Issue, Column } from "../types";

vi.mock("../api/board", () => ({ getBoard: vi.fn(), addColumn: vi.fn(), deleteColumn: vi.fn(), renameColumn: vi.fn() }));
vi.mock("../api/issue", () => ({ addIssue: vi.fn(), moveIssue: vi.fn(), assignIssue: vi.fn(), editIssue: vi.fn(), deleteIssue: vi.fn(), getIssueActivity: vi.fn() }));
vi.mock("../api/project", () => ({ getProjectMembers: vi.fn() }));
vi.mock("../api/profile", () => ({ getUserProject: vi.fn(), getUserProfile: vi.fn() }));
vi.mock("../api/notification", () => ({ getNotifications: vi.fn(), markAsRead: vi.fn(), markAllAsRead: vi.fn() }));
vi.mock("../api/comment", () => ({ getComments: vi.fn(), postComment: vi.fn(), editComment: vi.fn(), deleteComment: vi.fn() }));

import * as boardApi from "../api/board";
import * as issueApi from "../api/issue";
import * as projectApi from "../api/project";
import * as profileApi from "../api/profile";
import * as notificationApi from "../api/notification";
import * as commentApi from "../api/comment";

const person = { id: "u1", firstName: "Asha", lastName: "Rao" };
const makeIssue = (id: string, title: string, columnId: string): Issue => ({
  id, title, description: "", priority: "MEDIUM", type: "TASK", columnId, boardId: "b1",
  assigneeId: null, dueDate: null, assignee: null, reporter: person,
});

function makeBoard(): Board {
  const todo: Column = { id: "c1", name: "To Do", wipLimit: 3, isFinal: false, issues: [makeIssue("i1", "First", "c1"), makeIssue("i2", "Second", "c1"), makeIssue("i3", "Third", "c1")] };
  const doing: Column = { id: "c2", name: "Doing", wipLimit: 5, isFinal: false, issues: [makeIssue("i4", "Other", "c2")] };
  const done: Column = { id: "c3", name: "Done", wipLimit: 100, isFinal: true, issues: [] };
  return { id: "b1", name: "Sprint", projectId: "p1", columns: [todo, doing, done] };
}

function setup(role: string) {
  vi.mocked(boardApi.getBoard).mockResolvedValue(makeBoard());
  vi.mocked(projectApi.getProjectMembers).mockResolvedValue([]);
  vi.mocked(profileApi.getUserProject).mockResolvedValue([{ id: "m", userId: "u1", projectId: "p1", role, project: { id: "p1", name: "Proj", description: "" } }]);
  vi.mocked(profileApi.getUserProfile).mockResolvedValue({ id: "u1", email: "a@b.com", firstName: "Asha", role: "USER" });
  vi.mocked(notificationApi.getNotifications).mockResolvedValue([]);
  render(
    <MemoryRouter initialEntries={["/project/p1/board/b1"]}>
      <Routes><Route path="/project/:projectId/board/:boardId" element={<BoardPage />} /></Routes>
    </MemoryRouter>
  );
}

const card = (title: string) => screen.getByText(title).closest(".issue") as HTMLElement;
const column = (name: string) => screen.getByText(name).closest(".column") as HTMLElement;

beforeEach(() => vi.clearAllMocks());

describe("board page for a viewer", () => {
  it("has no way to add, drag, or manage anything", async () => {
    setup("PROJECT_VIEWER");
    await screen.findByText("First");
    expect(screen.queryByText("+ Add issue")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add column" })).not.toBeInTheDocument();
    expect(card("First")).toHaveAttribute("draggable", "false");
    expect(screen.getByText(/view-only/)).toBeInTheDocument();
    expect(within(column("To Do")).queryByTitle("Delete column")).not.toBeInTheDocument();
  });
});

describe("board page for a member", () => {
  it("can add issues and drag, but cannot manage columns", async () => {
    setup("MEMBER");
    await screen.findByText("First");
    expect(screen.getAllByText("+ Add issue")).toHaveLength(3);
    expect(card("First")).toHaveAttribute("draggable", "true");
    expect(screen.queryByRole("button", { name: "Add column" })).not.toBeInTheDocument();
  });

  it("shows how full each column is and marks a full one", async () => {
    setup("MEMBER");
    await screen.findByText("First");
    const full = within(column("To Do")).getByTitle("Issues / limit");
    expect(full).toHaveTextContent("3/3");
    expect(full).toHaveClass("full");
    expect(within(column("Doing")).getByTitle("Issues / limit")).not.toHaveClass("full");
  });

  it("moves to the bottom when dropped on empty column space", async () => {
    setup("MEMBER");
    await screen.findByText("First");
    vi.mocked(issueApi.moveIssue).mockResolvedValue({});
    fireEvent.dragStart(card("First"));
    fireEvent.drop(column("Doing"));
    await waitFor(() => expect(issueApi.moveIssue).toHaveBeenCalledWith("p1", "b1", "c1", "c2", "i1", 999));
  });

  it("inserts before the card it is dropped on, also inside the same column", async () => {
    setup("MEMBER");
    await screen.findByText("First");
    vi.mocked(issueApi.moveIssue).mockResolvedValue({});
    fireEvent.dragStart(card("Third"));
    fireEvent.drop(card("First"));
    await waitFor(() => expect(issueApi.moveIssue).toHaveBeenCalledWith("p1", "b1", "c1", "c1", "i3", 0));
  });

  it("does nothing when dropped back on its own column's empty space", async () => {
    setup("MEMBER");
    await screen.findByText("First");
    fireEvent.dragStart(card("First"));
    fireEvent.drop(column("To Do"));
    expect(issueApi.moveIssue).not.toHaveBeenCalled();
  });

  it("shows the server's WIP message when a move is refused", async () => {
    setup("MEMBER");
    await screen.findByText("First");
    vi.mocked(issueApi.moveIssue).mockRejectedValue(new Error('WIP limit reached for column "Doing" (max 5)'));
    fireEvent.dragStart(card("First"));
    fireEvent.drop(column("Doing"));
    expect(await screen.findByText(/WIP limit reached/)).toBeInTheDocument();
  });

  it("ignores a second drop while the first request is still running", async () => {
    setup("MEMBER");
    await screen.findByText("First");
    let finish: (v: unknown) => void = () => {};
    vi.mocked(issueApi.moveIssue).mockReturnValue(new Promise(r => { finish = r; }));
    fireEvent.dragStart(card("First"));
    fireEvent.drop(column("Doing"));
    fireEvent.dragStart(card("Second"));
    fireEvent.drop(column("Doing"));
    expect(issueApi.moveIssue).toHaveBeenCalledTimes(1);
    finish({});
  });
});

describe("board page for an owner", () => {
  it("cannot delete the final column and can cancel a rename with Escape", async () => {
    setup("GLOBAL_ADMIN");
    await screen.findByText("First");
    expect(within(column("To Do")).getByTitle("Delete column")).toBeInTheDocument();
    expect(within(column("Done")).queryByTitle("Delete column")).not.toBeInTheDocument();

    fireEvent.doubleClick(screen.getByText("To Do"));
    const input = screen.getByDisplayValue("To Do");
    await userEvent.clear(input);
    await userEvent.type(input, "Changed{Escape}");
    expect(boardApi.renameColumn).not.toHaveBeenCalled();
    expect(screen.getByText("To Do")).toBeInTheDocument();
  });

  it("saves a rename on Enter exactly once", async () => {
    setup("GLOBAL_ADMIN");
    await screen.findByText("First");
    vi.mocked(boardApi.renameColumn).mockResolvedValue({});
    fireEvent.doubleClick(screen.getByText("To Do"));
    const input = screen.getByDisplayValue("To Do");
    await userEvent.clear(input);
    await userEvent.type(input, "Backlog{Enter}");
    await waitFor(() => expect(boardApi.renameColumn).toHaveBeenCalledTimes(1));
    expect(boardApi.renameColumn).toHaveBeenCalledWith("p1", "c1", "Backlog");
  });
});

describe("board page errors", () => {
  it("shows the error and not an endless loading text when the board cannot be loaded", async () => {
    vi.mocked(boardApi.getBoard).mockRejectedValue(new Error("Board not found"));
    vi.mocked(projectApi.getProjectMembers).mockResolvedValue([]);
    vi.mocked(profileApi.getUserProject).mockResolvedValue([]);
    vi.mocked(profileApi.getUserProfile).mockResolvedValue({ id: "u1", email: "a@b.com", firstName: "Asha", role: "USER" });
    vi.mocked(notificationApi.getNotifications).mockResolvedValue([]);
    render(<MemoryRouter initialEntries={["/project/p1/board/b1"]}><Routes><Route path="/project/:projectId/board/:boardId" element={<BoardPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByText("Board not found")).toBeInTheDocument();
    expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
  });
});

describe("issue modal", () => {
  const issue = makeIssue("i1", "Original title", "c1");
  const columns = [{ id: "c1", name: "To Do", wipLimit: 3, isFinal: false, issues: [] }];

  function open(editor: boolean, overrides: Partial<Issue> = {}) {
    vi.mocked(commentApi.getComments).mockResolvedValue([]);
    const onClose = vi.fn();
    render(<IssueModal issue={{ ...issue, ...overrides }} columns={columns} columnName="To Do" members={[]} projectId="p1" boardId="b1" editor={editor} onClose={onClose} onChange={vi.fn()} />);
    return { onClose };
  }

  it("hides every edit control from viewers", async () => {
    open(false);
    await screen.findByText("Original title");
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Write a comment/)).not.toBeInTheDocument();
  });

  it("throws away unsaved edits when you press Cancel", async () => {
    open(true);
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const title = screen.getByDisplayValue("Original title");
    await userEvent.clear(title);
    await userEvent.type(title, "Typed but not saved");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByDisplayValue("Original title")).toBeInTheDocument();
  });

  it("shows the server message when saving fails", async () => {
    open(true);
    vi.mocked(issueApi.editIssue).mockRejectedValue(new Error("Title is required"));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await userEvent.clear(screen.getByDisplayValue("Original title"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Title is required")).toBeInTheDocument();
  });

  it("closes with Escape", async () => {
    const { onClose } = open(true);
    await screen.findByText("Original title");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("posts a comment once even if the button is double clicked, and trims it", async () => {
    open(true);
    vi.mocked(commentApi.postComment).mockResolvedValue({});
    await userEvent.type(await screen.findByPlaceholderText(/Write a comment/), "  hello  ");
    await userEvent.dblClick(screen.getByRole("button", { name: "Post comment" }));
    await waitFor(() => expect(commentApi.postComment).toHaveBeenCalledTimes(1));
    expect(commentApi.postComment).toHaveBeenCalledWith("p1", "b1", "i1", "hello");
  });

  it("will not post an empty comment", async () => {
    open(true);
    await screen.findByText("Original title");
    expect(screen.getByRole("button", { name: "Post comment" })).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText(/Write a comment/), "   ");
    expect(screen.getByRole("button", { name: "Post comment" })).toBeDisabled();
  });

  it("shows old html comments and html in text as plain text, never as markup", async () => {
    vi.mocked(commentApi.getComments).mockResolvedValue([
      { id: "k1", comment: "<p>old <b>bold</b> comment</p>", createdAt: "2026-01-01T10:00:00Z", user: person },
      { id: "k2", comment: "plain text without tags", createdAt: "2026-01-01T11:00:00Z", user: person },
    ]);
    render(<IssueModal issue={{ ...issue, description: "<img src=x onerror=alert(1)>" }} columns={columns} columnName="To Do" members={[]} projectId="p1" boardId="b1" editor={true} onClose={vi.fn()} onChange={vi.fn()} />);
    expect(await screen.findByText("old bold comment")).toBeInTheDocument();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img[src='x']")).toBeNull();
  });

  it("shows a due date without moving it to the previous day", async () => {
    open(false, { dueDate: "2027-01-15T00:00:00.000Z" });
    expect(await screen.findByText(/15 Jan 2027/)).toBeInTheDocument();
  });
});
