import { errorMessage } from "../utils/helpers";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { editProfile, editPassword, uploadAvatar, getUserProfile } from "../api/profile";

export default function EditProfile() {
  const [names, setNames] = useState({ firstName: "", middleName: "", lastName: "" });
  const [passwords, setPasswords] = useState({ oldPassword: "", newPassword: "" });
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    getUserProfile()
      .then(u => setNames({ firstName: u.firstName ?? "", middleName: u.middleName ?? "", lastName: u.lastName ?? "" }))
      .catch(() => {});
  }, []);
  const [error, setError] = useState("");

  // every form goes through here so success/error messages work the same way
  const run = async (action: () => Promise<unknown>, done: string) => {
    setMessage("");
    setError("");
    try {
      await action();
      setMessage(done);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <Navbar />
      <div className="page" style={{ maxWidth: 520 }}>
        <p className="crumbs"><Link to="/projects">Projects</Link> / Profile</p>
        <h1 style={{ marginBottom: 16 }}>Edit profile</h1>
        {message && <div className="ok">{message}</div>}
        {error && <div className="error">{error}</div>}

        <form className="card" onSubmit={e => { e.preventDefault(); run(() => editProfile(names.firstName, names.middleName, names.lastName), "Name updated"); }}>
          <h3 style={{ marginBottom: 10 }}>Name</h3>
          <div className="field"><input placeholder="First name" value={names.firstName} onChange={e => setNames({ ...names, firstName: e.target.value })} required /></div>
          <div className="field"><input placeholder="Middle name" value={names.middleName} onChange={e => setNames({ ...names, middleName: e.target.value })} /></div>
          <div className="field"><input placeholder="Last name" value={names.lastName} onChange={e => setNames({ ...names, lastName: e.target.value })} /></div>
          <button className="primary" type="submit">Save name</button>
        </form>

        <form className="card" style={{ marginTop: 14 }} onSubmit={e => { e.preventDefault(); run(() => editPassword(passwords.oldPassword, passwords.newPassword), "Password changed"); }}>
          <h3 style={{ marginBottom: 10 }}>Password</h3>
          <div className="field"><input type="password" placeholder="Current password" value={passwords.oldPassword} onChange={e => setPasswords({ ...passwords, oldPassword: e.target.value })} required /></div>
          <div className="field"><input type="password" placeholder="New password (8+ chars, upper, lower, digit, one of @$!%*?&)" value={passwords.newPassword} onChange={e => setPasswords({ ...passwords, newPassword: e.target.value })} required /></div>
          <button className="primary" type="submit">Change password</button>
        </form>

        <form className="card" style={{ marginTop: 14 }} onSubmit={e => { e.preventDefault(); if (file) run(() => uploadAvatar(file), "Photo updated, reload to see it"); }}>
          <h3 style={{ marginBottom: 10 }}>Photo</h3>
          <div className="field"><input type="file" accept="image/*" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div>
          <button className="primary" type="submit" disabled={!file}>Upload</button>
        </form>
      </div>
    </>
  );
}
