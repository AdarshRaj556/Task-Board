import { useEffect, useState } from "react";
import { getComments, postComment, editComment, deleteComment } from "../api/comment";
import { moveIssue, assignIssue, editIssue, deleteIssue, getIssueActivity } from "../api/issue";
import type { Activity, Column, Comment, Issue, Member } from "../types";
import { formatDate, fullName, plainText, errorMessage } from "../utils/helpers";

type Props = {
  issue: Issue;
  columns: Column[];
  columnName: string;
  members: Member[];
  projectId: string;
  boardId: string;
  editor: boolean;
  onClose: () => void;
  onChange: () => void;
};

const activityNames: Record<string, string> = {
  STATUS_CHANGED: "Moved",
  ASSIGNEE_CHANGED: "Reassigned",
  COMMENT_ADDED: "Comment added",
  COMMENT_EDITED: "Comment edited",
  COMMENT_DELETED: "Comment deleted",
};

export default function IssueModal({ issue, columns, columnName, members, projectId, boardId, editor, onClose, onChange }: Props) {
  const me = localStorage.getItem("userId");
  const [tab, setTab] = useState<"details" | "activity">("details");
  const [comments, setComments] = useState<Comment[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [newComment, setNewComment] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [error, setError] = useState("");
  const [posting, setPosting] = useState(false);

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    title: issue.title,
    description: issue.description,
    priority: issue.priority,
    dueDate: issue.dueDate ? issue.dueDate.slice(0, 10) : "",
  });

  const loadComments = () => getComments(projectId, boardId, issue.id).then(setComments).catch(err => setError(errorMessage(err)));
  const loadActivity = () => getIssueActivity(projectId, issue.id).then(setActivity).catch(err => setError(errorMessage(err)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => { loadComments(); }, [issue.id]);
  useEffect(() => { if (tab === "activity") loadActivity(); }, [tab, issue.id]);

  // run something, then refresh the board behind the modal
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setError("");
    try {
      await fn();
      after?.();
      onChange();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleSave = () =>
    run(
      () => editIssue(projectId, issue.id, { ...form, dueDate: form.dueDate || null }),
      () => setEditing(false)
    );

  const cancelEdit = () => {
    setForm({ title: issue.title, description: issue.description, priority: issue.priority, dueDate: issue.dueDate ? issue.dueDate.slice(0, 10) : "" });
    setEditing(false);
  };

  const handleDelete = () => {
    if (confirm("Delete this issue?")) run(() => deleteIssue(projectId, boardId, issue.id), onClose);
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || posting) return;
    setPosting(true);
    await run(() => postComment(projectId, boardId, issue.id, newComment.trim()), () => { setNewComment(""); loadComments(); });
    setPosting(false);
  };

  const handleSaveComment = (id: string) =>
    run(() => editComment(projectId, boardId, issue.id, id, editingText.trim()), () => { setEditingId(null); loadComments(); });

  const handleDeleteComment = (id: string) => {
    if (confirm("Delete this comment?")) run(() => deleteComment(projectId, boardId, issue.id, id), loadComments);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          {editing ? (
            <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
          ) : (
            <h2>{issue.title}</h2>
          )}
          <div style={{ display: "flex", gap: 6 }}>
            {editor && !editing && <button onClick={() => setEditing(true)}>Edit</button>}
            {editor && !editing && <button className="danger" onClick={handleDelete}>Delete</button>}
            {editing && <button className="primary" onClick={handleSave}>Save</button>}
            {editing && <button onClick={cancelEdit}>Cancel</button>}
            <button onClick={onClose}>Close</button>
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="tabs">
          <button className={tab === "details" ? "active" : ""} onClick={() => setTab("details")}>Details</button>
          <button className={tab === "activity" ? "active" : ""} onClick={() => setTab("activity")}>Activity</button>
        </div>

        {tab === "details" && (
          <>
            <div className="field">
              <div className="label muted small">Description</div>
              {editing ? (
                <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
              ) : (
                <p>{issue.description || <span className="muted">No description</span>}</p>
              )}
            </div>

            <div className="info">
              <div>
                <div className="label">Type</div>
                <span className={`tag ${issue.type}`}>{issue.type.toLowerCase()}</span>
              </div>
              <div>
                <div className="label">Priority</div>
                {editing ? (
                  <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}>
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </select>
                ) : (
                  <span className={`tag ${issue.priority}`}>{issue.priority.toLowerCase()}</span>
                )}
              </div>
              <div>
                <div className="label">Due date</div>
                {editing ? (
                  <input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} />
                ) : (
                  issue.dueDate ? new Date(issue.dueDate).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "UTC" }) : "None"
                )}
              </div>
              <div>
                <div className="label">Reporter</div>
                {fullName(issue.reporter)}
              </div>
              <div>
                <div className="label">Status</div>
                {editor ? (
                  <select value={issue.columnId} onChange={e => run(() => moveIssue(projectId, boardId, issue.columnId, e.target.value, issue.id, 999))}>
                    {columns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                ) : columnName}
              </div>
              <div>
                <div className="label">Assignee</div>
                {editor ? (
                  <select value={issue.assigneeId ?? ""} onChange={e => e.target.value && run(() => assignIssue(projectId, issue.id, e.target.value))}>
                    <option value="" disabled>Unassigned</option>
                    {members.map(m => <option key={m.userId} value={m.userId}>{fullName(m.user)}</option>)}
                  </select>
                ) : (
                  issue.assignee ? fullName(issue.assignee) : "Unassigned"
                )}
              </div>
            </div>

            <h2>Comments</h2>
            {comments.length === 0 && <p className="muted">No comments yet.</p>}
            {comments.map(c => (
              <div key={c.id} className="comment">
                <strong>{fullName(c.user)}</strong> <span className="muted small">{formatDate(c.createdAt)}</span>
                {editingId === c.id ? (
                  <>
                    <textarea value={editingText} onChange={e => setEditingText(e.target.value)} />
                    <button className="primary" onClick={() => handleSaveComment(c.id)}>Save</button>{" "}
                    <button onClick={() => setEditingId(null)}>Cancel</button>
                  </>
                ) : (
                  <p>{plainText(c.comment)}</p>
                )}
                {editor && c.user.id === me && editingId !== c.id && (
                  <span className="small">
                    <button className="link" onClick={() => { setEditingId(c.id); setEditingText(plainText(c.comment)); }}>Edit</button>{" "}
                    <button className="link" onClick={() => handleDeleteComment(c.id)}>Delete</button>
                  </span>
                )}
              </div>
            ))}

            {editor && (
              <form onSubmit={handlePost} style={{ marginTop: 12 }}>
                <textarea placeholder="Write a comment. Use @email to mention someone." value={newComment} onChange={e => setNewComment(e.target.value)} />
                <button className="primary" type="submit" style={{ marginTop: 6 }} disabled={posting || !newComment.trim()}>{posting ? "Posting..." : "Post comment"}</button>
              </form>
            )}
          </>
        )}

        {tab === "activity" && (
          <div>
            {activity.length === 0 && <p className="muted">No activity yet.</p>}
            {activity.map(a => (
              <div key={a.id} className="log">
                <strong>{activityNames[a.type] ?? a.type}</strong>
                {a.oldValue && ` ${plainText(a.oldValue)}`}
                {a.oldValue && a.newValue && " → "}
                {a.newValue && !a.oldValue && " "}
                {a.newValue && plainText(a.newValue)}
                <div className="muted small">{formatDate(a.createdAt)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
