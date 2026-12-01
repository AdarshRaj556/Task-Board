import { taskAssignedToUser, taskStatusChanged } from "../utils/notification";
import { AuditType, IssueType, NotificationType, PriorityType } from "../../generated/prisma/enums";
import { User } from "../../generated/prisma/client";
import { prisma } from "../prisma";
import { auditLog } from "../utils/auditLog";
import { isProjectMember, makeUsername } from "../utils/miscellaneous";
import { Prisma } from "../../generated/prisma/client";

// Lock the given columns until the transaction ends, so two requests can't
// read the same issue count / order number and then both write.
// Ids are sorted so two transactions always lock in the same order (no deadlock).
async function lockColumns(tx: Prisma.TransactionClient, ids: string[]) {
    const sorted = [...new Set(ids)].sort();
    for (const id of sorted) {
        await tx.$queryRaw`SELECT id FROM "Column" WHERE id = ${id} FOR UPDATE`;
    }
}


export const addIssueService = async (boardId:string,title: string,description: string,
    storyId: string | null,userId: string,
    columnId: string,issueType:IssueType,priority:PriorityType,dueDate: Date | null) => {
        if(storyId){
            if(issueType===IssueType.STORY){
                throw new Error("Inside story task and bug are the only issuetype");
            }
        }
        const issue = await prisma.$transaction(async (tx) => {
            await lockColumns(tx, [columnId]);
            const column = await tx.column.findUnique({ where: { id: columnId } });
            const inColumn = await tx.issue.count({ where: { columnId } });
            if (column && inColumn >= column.wipLimit) {
                throw new Error(`WIP limit reached for column "${column.name}" (max ${column.wipLimit})`);
            }
            const lastIssue = await tx.issue.findFirst({
                where: { columnId },
                orderBy: { order: "desc" }
            });
            return tx.issue.create({
                data: {
                    boardId,
                    title,
                    description,
                    order: lastIssue ? lastIssue.order + 1 : 0,
                    reporterId: userId,
                    columnId,
                    dueDate,
                    type: issueType,
                    priority,
                    ...(storyId && { storyId })
                }
            });
        });
        return issue;
};


export const changeColumnService = async (boardId:string,userId:string,
    projectId:string,columnId: string,
    issueId: string,toColumnId: string,toOrder: number)=>{
    await prisma.$transaction(async (tx) => {
        await lockColumns(tx, [columnId, toColumnId]);
        const column = await tx.column.findUnique({
            where:{
                id:columnId
            }
        })
        if ( !column){
            throw new Error("Column not found");
        }
        const toColumn= await tx.column.findUnique({
            where:{
                id:toColumnId,
            }
        })
        if(!toColumn) throw new Error("toColumn not found");
        const issue = await tx.issue.findUnique({
            where: { id: issueId }
        });
        if (!issue) throw new Error("Issue not found");
        if (issue.columnId !== columnId) throw new Error("Issue is not in the specified source column");

        // Enforce WIP limit when moving to a different column
        if (columnId !== toColumnId) {
            const destCount = await tx.issue.count({ where: { columnId: toColumnId } });
            if (destCount >= toColumn.wipLimit) {
                throw new Error(`WIP limit reached for column "${toColumn.name}" (max ${toColumn.wipLimit})`);
            }
        }

        if (column.boardId !== boardId) {
            throw new Error("Column does not belong to this project");
        }

        if (toColumn.boardId !== boardId) {
            throw new Error("Target column does not belong to this project");
        }

        if (issue.boardId !== boardId) {
            throw new Error("Issue does not belong to this project");
        }

        const fromOrder = issue.order;
        const count = await tx.issue.count({
            where: {
                columnId: toColumnId
            }
        });
        let safeToOrder = toOrder;
        if(safeToOrder<0){
            safeToOrder=0;
        }
        const maxOrder= columnId===toColumnId ? count-1:count;
        if( safeToOrder>maxOrder) safeToOrder=maxOrder;
        
        if(columnId===toColumnId){
            if (safeToOrder === fromOrder) return;
            if (safeToOrder > fromOrder) {
                await tx.issue.updateMany({
                    where: {
                        columnId,
                        order: {
                            gt: fromOrder,
                            lte: safeToOrder
                        }
                    },
                    data: {
                        order: { decrement: 1 }
                    }
                });
            } else {
                await tx.issue.updateMany({
                    where: {
                        columnId,
                        order: {
                            gte: safeToOrder,
                            lt: fromOrder
                        }
                    },
                    data: {
                        order: { increment: 1 }
                    }
                });
            }
            await tx.issue.update({
                where: { id: issueId },
                data: {
                    order: safeToOrder
                }
            });

            return;
        }
        await tx.issue.updateMany({
            where: {
                columnId,
                order: { gt: fromOrder }
            },
            data: {
                order: { decrement: 1 }
            }
        });
        await tx.issue.updateMany({
            where: {
                columnId: toColumnId,
                order: { gte: safeToOrder }
            },
            data: {
                order: { increment: 1 }
            }
        });
        await tx.issue.update({
            where: { id: issueId },
            data: {
                columnId: toColumnId,
                order: safeToOrder
            }
        });
        await taskStatusChanged(tx,projectId,issue,column,toColumn,userId);
        await auditLog(tx,column.name,toColumn.name,issueId,AuditType.STATUS_CHANGED);
    });
}


export const assignIssueService = async (projectId:string,actor:User,assigneeId:string,issueId:string)=>{
    await prisma.$transaction( async (tx)=>{
        const assignee= await tx.user.findUnique({
            where:{
                id:assigneeId
            }
        })
        if(!assignee)throw new Error("Assignee not found");
        const issue= await  tx.issue.findUnique({
            where:{
                id:issueId,
            },
            include:{
                assignee:true
            }
        })
        if(!issue) throw new Error("Issue is not present");
        await isProjectMember(tx,assigneeId,projectId);

        if (issue.assigneeId === assigneeId) return;   // already assigned to this person
        const previousAssigned = issue.assignee ? makeUsername(issue.assignee) : "Unassigned";
        await auditLog(tx,previousAssigned,makeUsername(assignee),issueId,AuditType.ASSIGNEE_CHANGED);
        await tx.issue.update({
            where:{
                id:issueId
            },
            data:{
                assigneeId:assigneeId,
            }
        })
        if( actor.id!==assigneeId){
            await taskAssignedToUser(tx,assigneeId,actor,issue)
        }
    })
}

export const editIssueService = async (
    issueId: string,
    data: { title?: string; description?: string; priority?: PriorityType; dueDate?: Date | null }
) => {
    const issue = await prisma.issue.findUnique({ where: { id: issueId } });
    if (!issue) throw new Error("Issue not found");
    return await prisma.issue.update({ where: { id: issueId }, data });
};

export const deleteIssueService = async (issueId: string) => {
    const issue = await prisma.issue.findUnique({ where: { id: issueId } });
    if (!issue) throw new Error("Issue not found");
    await prisma.issue.delete({ where: { id: issueId } });
};

export const getIssueActivityService = async (issueId: string) => {
    return await prisma.auditLog.findMany({
        where: { issueId },
        orderBy: { createdAt: 'asc' }
    });
};