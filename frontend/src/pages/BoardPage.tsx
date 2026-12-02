import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import IssueModal from "./IssueModal";
import { getBoard, addColumn, deleteColumn, renameColumn } from "../api/board";
import { addIssue, moveIssue } from "../api/issue";
import { getProjectMembers } from "../api/project";
import type { Board, Issue, Member } from "../types";
import { canEdit, canManage, errorMessage } from "../utils/helpers";
import { useProjectRole } from "../utils/useProjectRole";

const emptyIssue = { title: "", description: "", type: "TASK", priority: "MEDIUM", dueDate: "" };

export default function BoardPage() {
  const { projectId, boardId } = useParams<{ projectId: string; boardId: string }>();
  const { role, project } = useProjectRole(projectId);
  const manager = canManage(role);
  const editor = canEdit(role);

  const [board, setBoard] = useState<Board | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");
  const [openIssueId, setOpenIssueId] = useState<string | null>(null);

  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [newIssue, setNewIssue] = useState(emptyIssue);
  const [newColumn, setNewColumn] = useState("");
  const [newWip, setNewWip] = useState(10);

  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameDone = useRef(false);   // set when Enter / Escape already handled the rename

  const dragging = useRef<{ issueId: string; fromColumnId: string } | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);

  const load = () =>
    getBoard(projectId!, boardId!)
      .then(setBoard)
      .catch(err => setError(errorMessage(err)));

  useEffect(() => {
    if (!projectId || !boardId) return;
    load();
    getProjectMembers(projectId).then(setMembers).catch(console.error);
  }, [projectId, boardId]);

  // run an api call, reload the board afterwards and show any error
  const busy = useRef(false);
  const act = async (fn: () => Promise<unknown>) => {
    if (busy.current) return;   // ignore double clicks while a request is running
    busy.current = true;
    setError("");
    try {
      await fn();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      busy.current = false;
    }
  };

  const handleAddIssue = (e: React.FormEvent) => {
    e.preventDefault();
    const f = newIssue;
    act(async () => {
      await addIssue(projectId!, boardId!, addingTo!, f.title, f.description, f.type, f.priority, f.dueDate || undefined);
      setNewIssue(emptyIssue);
      setAddingTo(null);
    });
  };

  const handleAddColumn = (e: React.FormEvent) => {
    e.preventDefault();
    act(async () => {
      await addColumn(projectId!, boardId!, newColumn, newWip);
      setNewColumn("");
    });
  };

  const handleRename = (columnId: string) => {
    const name = renameValue.trim();
    setRenaming(null);
    if (name) act(() => renameColumn(projectId!, columnId, name));
  };

  const handleDelete = (columnId: string) => {
    if (confirm("Delete this column and every issue in it?")) {
      act(() => deleteColumn(projectId!, boardId!, columnId));
    }
  };

  // toOrder is the position in the column; dropping on empty space uses a big number = bottom
  const handleDrop = (toColumnId: string, toOrder = 999) => {
    const drag = dragging.current;
    dragging.current = null;
    setOverColumn(null);
    if (!drag) return;
    if (drag.fromColumnId === toColumnId && toOrder === 999) return;
    act(() => moveIssue(projectId!, boardId!, drag.fromColumnId, toColumnId, drag.issueId, toOrder));
  };

  if (!board) {
    return (
      <>
        <Navbar />
        <div className="page">{error ? <div className="error">{error}</div> : <p className="muted">Loading...</p>}</div>
      </>
    );
  }

  const openIssue: Issue | undefined = board.columns.flatMap(c => c.issues).find(i => i.id === openIssueId);
  const openColumn = board.columns.find(c => c.issues.some(i => i.id === openIssueId));

  return (
    <>
      <Navbar />
      <div className="page wide">
        <p className="crumbs"><Link to="/projects">Projects</Link> / <Link to={`/project/${projectId}`}>{project?.name ?? "Project"}</Link> / {board.name}</p>
        <div className="page-head">
          <h1>{board.name}</h1>
          {manager && (
            <form className="form-row" style={{ margin: 0 }} onSubmit={handleAddColumn}>
              <input style={{ width: 160 }} placeholder="New column" value={newColumn} onChange={e => setNewColumn(e.target.value)} required />
              <input style={{ width: 70 }} type="number" min={1} title="Max issues (WIP limit)" value={newWip} onChange={e => setNewWip(Number(e.target.value))} />
              <button type="submit">Add column</button>
            </form>
          )}
        </div>
        {!editor && role && <p className="muted" style={{ marginBottom: 10 }}>You have view-only access to this project.</p>}
        {error && <div className="error">{error}</div>}

        <div className="board">
          {board.columns.map(col => (
            <div
              key={col.id}
              className={col.id === overColumn ? "column over" : "column"}
              onDragOver={e => { e.preventDefault(); setOverColumn(col.id); }}
              onDragLeave={() => setOverColumn(null)}
              onDrop={() => handleDrop(col.id)}
            >
              <div className="column-head">
                {renaming === col.id ? (
                  <input
                    autoFocus
                    value={renameValue}
                    onChange={e => setRenameValue(e.target.value)}
                    onBlur={() => {
                      if (renameDone.current) renameDone.current = false;
                      else handleRename(col.id);
                    }}
                    onKeyDown={e => {
                      if (e.key === "Enter") { renameDone.current = true; handleRename(col.id); }
                      if (e.key === "Escape") { renameDone.current = true; setRenaming(null); }
                    }}
                  />
                ) : (
                  <span
                    title={manager ? "Double click to rename" : undefined}
                    onDoubleClick={() => { if (manager) { setRenaming(col.id); setRenameValue(col.name); } }}
                  >
                    {col.name}
                  </span>
                )}
                <span>
                  <span className={col.issues.length >= col.wipLimit ? "full" : "muted"} title="Issues / limit">
                    {col.issues.length}/{col.wipLimit}
                  </span>
                  {manager && !col.isFinal && (
                    <button className="link" style={{ marginLeft: 8 }} onClick={() => handleDelete(col.id)} title="Delete column">x</button>
                  )}
                </span>
              </div>

              {col.issues.map((issue, index) => (
                <div
                  key={issue.id}
                  className="issue"
                  draggable={editor}
                  onDragStart={() => { dragging.current = { issueId: issue.id, fromColumnId: col.id }; }}
                  onDrop={e => { e.stopPropagation(); handleDrop(col.id, index); }}
                  onClick={() => setOpenIssueId(issue.id)}
                >
                  <div>{issue.title}</div>
                  <div className="meta">
                    <div className="tags">
                      <span className={`tag ${issue.priority}`}>{issue.priority.toLowerCase()}</span>
                      <span className={`tag ${issue.type}`}>{issue.type.toLowerCase()}</span>
                    </div>
                    {issue.assignee && <img className="avatar small" src={issue.assignee.avatarUrl ?? ""} title={issue.assignee.firstName} alt="" />}
                  </div>
                </div>
              ))}

              {editor && (addingTo === col.id ? (
                <form className="new-issue" onSubmit={handleAddIssue}>
                  <input placeholder="Title" value={newIssue.title} onChange={e => setNewIssue({ ...newIssue, title: e.target.value })} required autoFocus />
                  <textarea placeholder="Description" value={newIssue.description} onChange={e => setNewIssue({ ...newIssue, description: e.target.value })} />
                  <div className="two">
                    <select value={newIssue.type} onChange={e => setNewIssue({ ...newIssue, type: e.target.value })}>
                      <option value="TASK">Task</option>
                      <option value="BUG">Bug</option>
                      <option value="STORY">Story</option>
                    </select>
                    <select value={newIssue.priority} onChange={e => setNewIssue({ ...newIssue, priority: e.target.value })}>
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="CRITICAL">Critical</option>
                    </select>
                  </div>
                  <input type="date" value={newIssue.dueDate} onChange={e => setNewIssue({ ...newIssue, dueDate: e.target.value })} />
                  <div className="two">
                    <button className="primary" type="submit">Add</button>
                    <button type="button" onClick={() => setAddingTo(null)}>Cancel</button>
                  </div>
                </form>
              ) : (
                <button className="add-link" onClick={() => setAddingTo(col.id)}>+ Add issue</button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {openIssue && openColumn && (
        <IssueModal
          issue={openIssue}
          columns={board.columns}
          columnName={openColumn.name}
          members={members}
          projectId={projectId!}
          boardId={boardId!}
          editor={editor}
          onClose={() => setOpenIssueId(null)}
          onChange={load}
        />
      )}
    </>
  );
}
