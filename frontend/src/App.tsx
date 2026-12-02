import { BrowserRouter, Routes, Route, Navigate, Link } from "react-router-dom";
import type { ReactNode } from "react";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Projects from "./pages/Projects";
import EditProfile from "./pages/EditProfile";
import ProjectPage from "./pages/ProjectPage";
import BoardPage from "./pages/BoardPage";

// pages behind login. The real check happens on the server, this just avoids showing empty pages
function Private({ children }: { children: ReactNode }) {
  if (!localStorage.getItem("userId")) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function NotFound() {
  return (
    <div className="auth">
      <h1>Page not found</h1>
      <p className="muted">The address does not exist. <Link to="/projects">Go to your projects</Link></p>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/projects" element={<Private><Projects /></Private>} />
        <Route path="/profile" element={<Navigate to="/projects" replace />} />
        <Route path="/profile/editProfile" element={<Private><EditProfile /></Private>} />
        <Route path="/project/:projectId" element={<Private><ProjectPage /></Private>} />
        <Route path="/project/:projectId/board/:boardId" element={<Private><BoardPage /></Private>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
