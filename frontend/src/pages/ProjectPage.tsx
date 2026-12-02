import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getBoards, createBoard } from "../api/board";
import { getProjectMembers } from "../api/project";
import { addMemberToProject, changeMemberRole } from "../api/admin";
import { getUserProfile } from "../api/profile";
import type { Board, Member, User } from "../types";
import { canManage, fullName, roleLabel, errorMessage } from "../utils/helpers";
import { useProjectRole } from "../utils/useProjectRole";

export default function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { role, project } = useProjectRole(projectId);
  const manager = canManage(role);

  const [me, setMe] = useState<User | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [boardName, setBoardName] = useState("");
  const [emails, setEmails] = useState("");
  const [newRole, setNewRole] = useState("MEMBER");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const loadMembers = () => getProjectMembers(projectId!).then(setMembers).catch(console.error);

  useEffect(() => {
    if (!projectId) return;
    getUserProfile().then(setMe).catch(console.error);
    getBoards(projectId).then(setBoards).catch(err => setError(errorMessage(err))).finally(() => setLoaded(true));
    loadMembers();
  }, [projectId]);

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const board = await createBoard(projectId!, boardName);
      setBoards([...boards, board]);
      setBoardName("");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleAddMembers = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setError("");
    const list = emails.split(",").map(s => s.trim()).filter(Boolean);
    try {
      const res = await addMemberToProject(list, newRole, projectId!);
      setMessage(res.message);
      setEmails("");
      loadMembers();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleRoleChange = async (userId: string, value: string) => {
    setError("");
    try {
      await changeMemberRole(projectId!, userId, value);
      loadMembers();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  // not a member (or project does not exist): nothing else on the page would work
  if (loaded && error && !project) {
    return (
      <>
        <Navbar />
        <div className="page">
          <div className="error">{error}</div>
          <Link to="/projects">Back to your projects</Link>
        </div>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <div className="page">
        <p className="crumbs"><Link to="/projects">Projects</Link> / {project?.name}</p>
        {error && <div className="error">{error}</div>}
        {message && <div className="ok">{message}</div>}

        <h1>{project?.name}</h1>
        <p className="muted" style={{ marginBottom: 8 }}>{project?.description}</p>
        <h2>Boards</h2>
        {manager && (
          <form className="form-row" onSubmit={handleCreateBoard}>
            <input placeholder="New board name" value={boardName} onChange={e => setBoardName(e.target.value)} required />
            <button className="primary" type="submit">Create board</button>
          </form>
        )}
        {loaded && boards.length === 0 && !error && <p className="muted">No boards yet.</p>}
        <div className="grid">
          {boards.map(b => (
            <Link key={b.id} to={`/project/${projectId}/board/${b.id}`} className="card">
              <h3>{b.name}</h3>
              <p className="muted small">{b.columns.map(c => c.name).join(" → ")}</p>
            </Link>
          ))}
        </div>

        <h2>Members</h2>
        {manager && (
          <form className="form-row" onSubmit={handleAddMembers}>
            <input placeholder="Emails, separated by commas" value={emails} onChange={e => setEmails(e.target.value)} required />
            <select style={{ width: 150 }} value={newRole} onChange={e => setNewRole(e.target.value)}>
              <option value="MEMBER">Member</option>
              <option value="PROJECT_VIEWER">Viewer</option>
              {me?.role === "ADMIN" && <option value="PROJECT_ADMIN">Admin</option>}
            </select>
            <button className="primary" type="submit">Add</button>
          </form>
        )}
        <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Email</th><th>Role</th></tr>
          </thead>
          <tbody>
            {members.map(m => (
              <tr key={m.id}>
                <td>{fullName(m.user)}{m.userId === me?.id && " (you)"}</td>
                <td className="muted">{m.user.email}</td>
                <td>
                  {manager && m.role !== "GLOBAL_ADMIN" && m.userId !== me?.id && (m.role !== "PROJECT_ADMIN" || me?.role === "ADMIN") ? (
                    <select value={m.role} onChange={e => handleRoleChange(m.userId, e.target.value)}>
                      <option value="MEMBER">Member</option>
                      <option value="PROJECT_VIEWER">Viewer</option>
                      {me?.role === "ADMIN" && <option value="PROJECT_ADMIN">Admin</option>}
                    </select>
                  ) : (
                    roleLabel(m.role)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </>
  );
}
