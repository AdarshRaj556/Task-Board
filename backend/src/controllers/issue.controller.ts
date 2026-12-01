import { AuthRequest } from "../types/authRequest";
import { Response } from "express";
import { addIssueService ,changeColumnService,assignIssueService, editIssueService, deleteIssueService, getIssueActivityService } from "../services/issue.services";
import { IssueType ,PriorityType} from "../../generated/prisma/enums";
import { User } from "../../generated/prisma/client";
import { cleanText, isText, parseDate, LIMITS } from "../utils/validate";
// checks the fields shared by create and edit; returns an error text or null
function checkIssueFields(body: any, creating: boolean): string | null {
    const { title, description, priority, type, dueDate } = body ?? {};
    if (creating || title !== undefined) {
        if (!cleanText(title)) return "Title is required";
        if (title.trim().length > LIMITS.title) return `Title can be at most ${LIMITS.title} characters`;
    }
    if (description !== undefined && description !== null) {
        if (!isText(description)) return "Description must be text";
        if (description.length > LIMITS.description) return `Description can be at most ${LIMITS.description} characters`;
    }
    if (priority !== undefined && !Object.values(PriorityType).includes(priority)) return "Invalid priority";
    if (type !== undefined && !Object.values(IssueType).includes(type)) return "Invalid type";
    const date = parseDate(dueDate);
    if (date && isNaN(date.getTime())) return "Invalid due date";
    return null;
}

export const addIssue= async (req:AuthRequest,res:Response)=>{
    try{
        const problem = checkIssueFields(req.body, true);
        if (problem) return res.status(400).json({ message: problem });
        const issue= await addIssueService(
            req.params.boardId as string,
            req.body.title.trim(),
            (req.body.description ?? "") as string,
            req.body?.storyId || null,
            req.user!.id as string,
            req.params.columnId as string,
            (req.body.type as IssueType) || IssueType.TASK,
            (req.body.priority as PriorityType) || PriorityType.MEDIUM,
            (parseDate(req.body?.dueDate) as Date | null) ?? null,
        )
        return res.status(201).json({
            message: "Issue Created Successfully",
            data: issue
        });
    }catch(err: any){
        return res.status(400).json({
            message: err.message || "Could not create issue"
        })
    }
}

export const changeColumn= async (req:AuthRequest,res:Response)=>{
    try{
        const { fromColumnId, toOrder } = req.body ?? {};
        if (typeof fromColumnId !== "string" || typeof toOrder !== "number" || !Number.isFinite(toOrder)) {
            return res.status(400).json({ message: "fromColumnId and a numeric toOrder are required" });
        }
        const changeColumn= await changeColumnService(
            req.params.boardId as string,
            req.user!.id as string,
            req.params.projectId as string,
            req.body.fromColumnId as string,
            req.params.issueId as string,
            req.params.toColumnId as string,
            req.body.toOrder as number,

        );
        return res.status(200).json({
            message:"Column Changed Successful",
            data:changeColumn
        })
    }catch(err: any){
        // everything the service throws here is caused by the request (wrong ids, full column)
        return res.status(400).json({
            message: err.message || "Internal Server Error"
        })
    }
}

export const assignIssue= async (req:AuthRequest,res:Response)=>{
    try{
        const assignIssue= await assignIssueService(
            req.params.projectId as string,
            req.user as User,
            req.params.assigneeId as string,
            req.params.issueId as string,
        )
        return res.status(200).json({
            message:"User assigned Successfully",
            data:assignIssue
        })
    }catch(err: any){
        return res.status(400).json({
            message: err.message || "Could not assign issue"
        })
    }
}

export const editIssue = async (req: AuthRequest, res: Response) => {
    try {
        const problem = checkIssueFields(req.body, false);
        if (problem) return res.status(400).json({ message: problem });
        const { title, description, priority, dueDate } = req.body;
        const issue = await editIssueService(req.params.issueId as string, {
            ...(title !== undefined && { title: title.trim() }),
            ...(description !== undefined && { description: description ?? "" }),
            ...(priority !== undefined && { priority: priority as PriorityType }),
            ...(dueDate !== undefined && { dueDate: parseDate(dueDate) as Date | null }),
        });
        return res.status(200).json({ message: "Issue updated", data: issue });
    } catch (err: any) {
        return res.status(500).json({ message: err.message || "Internal Server Error" });
    }
};

export const deleteIssue = async (req: AuthRequest, res: Response) => {
    try {
        await deleteIssueService(req.params.issueId as string);
        return res.status(200).json({ message: "Issue deleted" });
    } catch (err: any) {
        return res.status(404).json({ message: err.message || "Issue not found" });
    }
};

export const getIssueActivity = async (req: AuthRequest, res: Response) => {
    try {
        const activity = await getIssueActivityService(req.params.issueId as string);
        return res.status(200).json({ data: activity });
    } catch (err) {
        return res.status(500).json({ message: "Internal Server Error" });
    }
};