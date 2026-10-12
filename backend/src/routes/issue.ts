import express from 'express'
import { userAuth } from '../middlewares/userAuth';
import { projectMemberAuth, projectWriterAuth } from '../middlewares/projectMemberAuth';
import { projectScope } from '../middlewares/projectScope';
import { addIssue, changeColumn, assignIssue, editIssue, deleteIssue, getIssueActivity } from '../controllers/issue.controller';
const issueRouter= express.Router();

issueRouter.post("/:projectId/:boardId/:columnId/addIssue", userAuth, projectWriterAuth, projectScope, addIssue);

issueRouter.patch("/:projectId/:boardId/:toColumnId/:issueId/changeColumn", userAuth, projectWriterAuth, projectScope, changeColumn);

issueRouter.post("/:projectId/:issueId/:assigneeId", userAuth, projectWriterAuth, projectScope, assignIssue);

issueRouter.patch("/:projectId/:issueId/edit", userAuth, projectWriterAuth, projectScope, editIssue);

issueRouter.delete("/:projectId/:boardId/:issueId", userAuth, projectWriterAuth, projectScope, deleteIssue);

issueRouter.get("/:projectId/:issueId/activity", userAuth, projectMemberAuth, projectScope, getIssueActivity);

export {issueRouter};
