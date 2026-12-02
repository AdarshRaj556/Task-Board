import { errorMessage } from "../utils/helpers";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loginUser } from "../api/auth";

export default function Login() {
  const navigate = useNavigate();
  const justSignedUp = (useLocation().state as { signedUp?: boolean } | null)?.signedUp;
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await loginUser(email, password);
      localStorage.setItem("userId", data.user.id);
      navigate("/projects", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <h1>TaskBoard</h1>
      <p className="muted">Sign in to see your projects.</p>
      <form className="card" onSubmit={handleSubmit}>
        {justSignedUp && !error && <div className="ok">Account created. Please sign in.</div>}
        {error && <div className="error">{error}</div>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
        </div>
        <button className="primary" type="submit" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
        <p className="muted">No account? <Link to="/signup">Sign up</Link></p>
      </form>
    </div>
  );
}
