import { errorMessage } from "../utils/helpers";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { signUpUser } from "../api/auth";

export default function Signup() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ firstName: "", middleName: "", lastName: "", email: "", password: "" });
  const [error, setError] = useState("");

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: e.target.value });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await signUpUser(form.firstName, form.middleName, form.lastName, form.email, form.password);
      navigate("/");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="auth">
      <h1>Create an account</h1>
      <form className="card" onSubmit={handleSubmit}>
        {error && <div className="error">{error}</div>}
        <div className="two">
          <div className="field">
            <label>First name</label>
            <input value={form.firstName} onChange={set("firstName")} required />
          </div>
          <div className="field">
            <label>Last name</label>
            <input value={form.lastName} onChange={set("lastName")} />
          </div>
        </div>
        <div className="field">
          <label>Middle name (optional)</label>
          <input value={form.middleName} onChange={set("middleName")} />
        </div>
        <div className="field">
          <label>Email</label>
          <input type="email" value={form.email} onChange={set("email")} required />
        </div>
        <div className="field">
          <label>Password</label>
          <input type="password" value={form.password} onChange={set("password")} required />
          <div className="muted small">At least 8 characters with upper and lower case, a digit and one of @$!%*?&</div>
        </div>
        <button className="primary" type="submit">Sign up</button>
        <p className="muted">Already registered? <Link to="/">Sign in</Link></p>
      </form>
    </div>
  );
}
