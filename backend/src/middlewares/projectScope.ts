import { Response, NextFunction } from "express";
import { prisma } from "../prisma";
import { AuthRequest } from "../types/authRequest";

// Membership is checked against the projectId in the url, so every other id in
// the url (board, column, issue, comment) has to really belong to that project.
// Without this a member of project A could edit issues of project B.
export const projectScope = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { projectId, boardId, columnId, toColumnId, issueId, commentId } = req.params as Record<string, string | undefined>;

    if (boardId) {
      const board = await prisma.board.findUnique({ where: { id: boardId } });
      if (!board || board.projectId !== projectId) {
        return res.status(404).json({ message: "Board not found in this project" });
      }
    }

    for (const id of [columnId, toColumnId]) {
      if (!id) continue;
      const column = await prisma.column.findUnique({ where: { id }, include: { board: true } });
      if (!column || column.board.projectId !== projectId || (boardId && column.boardId !== boardId)) {
        return res.status(404).json({ message: "Column not found in this board" });
      }
    }

    if (issueId) {
      const issue = await prisma.issue.findUnique({ where: { id: issueId }, include: { board: true } });
      if (!issue || issue.board.projectId !== projectId || (boardId && issue.boardId !== boardId)) {
        return res.status(404).json({ message: "Issue not found in this project" });
      }
    }

    if (commentId) {
      const comment = await prisma.comment.findUnique({ where: { id: commentId } });
      if (!comment || (issueId && comment.issueId !== issueId)) {
        return res.status(404).json({ message: "Comment not found on this issue" });
      }
    }

    next();
  } catch (err) {
    return res.status(500).json({ message: "Server error" });
  }
};
