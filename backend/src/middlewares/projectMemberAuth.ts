import { Response, NextFunction } from "express";
import { prisma } from "../prisma";
import { AuthRequest } from "../types/authRequest";

const loadMember = (userId: string, projectId: string) =>
  prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId } },
  });

// Any member of the project (including read-only viewers) may pass.
const projectMemberAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const member = await loadMember(req.user!.id, req.params.projectId as string);
    if (!member) {
      return res.status(403).json({ message: "Access denied. Must be member of Project" });
    }
    next();
  } catch (error) {
    return res.status(500).json({ message: "Server error" });
  }
};

// Members who may change things: everyone except PROJECT_VIEWER (read-only).
const projectWriterAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const member = await loadMember(req.user!.id, req.params.projectId as string);
    if (!member) {
      return res.status(403).json({ message: "Access denied. Must be member of Project" });
    }
    if (member.role === "PROJECT_VIEWER") {
      return res.status(403).json({ message: "Viewers have read-only access" });
    }
    next();
  } catch (error) {
    return res.status(500).json({ message: "Server error" });
  }
};

export { projectMemberAuth, projectWriterAuth };
