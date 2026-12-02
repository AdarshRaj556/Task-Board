import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getUserProfile, logout } from "../api/profile";
import { getNotifications, markAsRead, markAllAsRead } from "../api/notification";
import type { User, Notification } from "../types";
import { formatDate } from "../utils/helpers";

export default function Navbar() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState<"" | "bell" | "menu">("");
  const box = useRef<HTMLDivElement>(null);

  // close the dropdown when clicking somewhere else or pressing Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen("");
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen("");
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    getUserProfile().then(setUser).catch(() => {});
  }, []);

  useEffect(() => {
    const load = () => getNotifications().then(setNotifications).catch(() => {});
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);

  const unread = notifications.filter(n => !n.isRead).length;

  const readOne = async (id: string) => {
    await markAsRead(id);
    setNotifications(list => list.map(n => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const readAll = async () => {
    await markAllAsRead();
    setNotifications(list => list.map(n => ({ ...n, isRead: true })));
  };

  const handleLogout = async () => {
    await logout().catch(() => {});
    localStorage.removeItem("userId");
    navigate("/", { replace: true });
  };

  return (
    <div className="navbar">
      <Link to="/projects" className="brand">TaskBoard</Link>

      {user && (
        <div className="right" ref={box}>
          <button onClick={() => setOpen(open === "bell" ? "" : "bell")}>
            Notifications{unread > 0 && <span className="count">{unread}</span>}
          </button>

          <button className="avatar-btn" onClick={() => setOpen(open === "menu" ? "" : "menu")}>
            <img className="avatar" src={user.avatarUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(user.firstName)}`} alt={user.firstName} />
          </button>

          {open === "bell" && (
            <div className="dropdown">
              <div className="top">
                <span>Notifications</span>
                {unread > 0 && <button className="link" onClick={readAll}>Mark all read</button>}
              </div>
              {notifications.length === 0 && <div className="item muted">Nothing yet</div>}
              {notifications.map(n => (
                <div key={n.id} className={n.isRead ? "item" : "item unread"} onClick={() => !n.isRead && readOne(n.id)}>
                  <div>{n.message}</div>
                  <div className="muted small">{formatDate(n.createdAt)}</div>
                </div>
              ))}
            </div>
          )}

          {open === "menu" && (
            <div className="dropdown menu">
              <div className="item muted small">{user.email}</div>
              <Link to="/profile/editProfile" className="item" onClick={() => setOpen("")}>Edit profile</Link>
              <div className="item" onClick={handleLogout}>Log out</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
