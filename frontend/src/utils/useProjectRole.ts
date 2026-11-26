import { useEffect, useState } from "react";
import { getUserProject } from "../api/profile";
import type { Membership, Project } from "../types";

// looks up the logged in user's role (and the project itself) from their memberships
export function useProjectRole(projectId: string | undefined) {
  const [role, setRole] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    getUserProject()
      .then((list: Membership[]) => {
        const found = list.find(m => m.projectId === projectId);
        setRole(found ? found.role : null);
        setProject(found ? found.project : null);
      })
      .catch(() => setRole(null));
  }, [projectId]);

  return { role, project };
}
