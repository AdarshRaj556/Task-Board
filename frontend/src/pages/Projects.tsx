import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getUserProfile, getUserProject } from "../api/profile";
import { createProject } from "../api/admin";
import type { Membership, User } from "../types";
import { roleLabel, errorMessage } from "../utils/helpers";

export default function Projects() {
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Membership[]>([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = () =>
    getUserProject()
      .then(setProjects)
      .catch(err => setError(errorMessage(err)))
      .finally(() => setLoaded(true));

  useEffect(() => {
    getUserProfile().then(setUser).catch(console.error);
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createProject(name, description);
      setName("");
      setDescription("");
      setShowForm(false);
      setError("");
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const shown = projects.filter(m => m.project.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <Navbar />
      <div className="page">
        <div className="page-head">
          <h1>Projects</h1>
          {user?.role === "ADMIN" && (
            <button className="primary" onClick={() => setShowForm(!showForm)}>
              {showForm ? "Cancel" : "New project"}
            </button>
          )}
        </div>

        {showForm && (
          <form className="card" style={{ marginBottom: 16 }} onSubmit={handleCreate}>
            {error && <div className="error">{error}</div>}
            <div className="field">
              <label htmlFor="project-name">Name</label>
              <input id="project-name" value={name} onChange={e => setName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="project-description">Description</label>
              <textarea id="project-description" value={description} onChange={e => setDescription(e.target.value)} required />
            </div>
            <button className="primary" type="submit">Create project</button>
          </form>
        )}

        {error && !showForm && <div className="error">{error}</div>}

        <div className="form-row">
          <input placeholder="Search projects" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {!loaded ? (
          <p className="muted">Loading...</p>
        ) : shown.length === 0 ? (
          <p className="muted">
            {projects.length === 0 ? "You are not in any project yet. Ask an admin to add you." : "No project matches your search."}
          </p>
        ) : (
          <div className="grid">
            {shown.map(m => (
              <Link key={m.id} to={`/project/${m.projectId}`} className="card">
                <h3>{m.project.name}</h3>
                <p className="muted">{m.project.description}</p>
                <p className="small" style={{ marginTop: 8 }}><span className="tag">{roleLabel(m.role)}</span></p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
