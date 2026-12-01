import { Response } from "express";
import { AuthRequest } from "../types/authRequest";
import { createBoardService,addColumnService,deleteColumnService,renameColumnService } from "../services/board.services";
import { cleanText, LIMITS } from "../utils/validate";

// turns a thrown error into a response: duplicate names and our own messages are the caller's fault
function sendError(res: Response, err: any) {
    if (err.code === "P2002") {
        return res.status(400).json({ message: "That name is already used in this board" });
    }
    if (err.code === "P2025") {
        return res.status(404).json({ message: "Not found" });
    }
    if (err.isUserError) {
        return res.status(400).json({ message: err.message });
    }
    return res.status(500).json({ message: "Internal Server Error" });
}

const badName = (name: string | null) => !name || name.length > LIMITS.name;

export const createBoard = async (req: AuthRequest, res: Response) => {
    try {
        const name = cleanText(req.body?.name);
        if (badName(name)) {
            return res.status(400).json({ message: "Board name is required (max 100 characters)" });
        }
        const board = await createBoardService(req.params.projectId as string, name!);
        return res.status(201).json({
            message: "Board Created Successfully",
            data: board
        });
    } catch (err) {
        return sendError(res, err);
    }
};

export const addColumn= async (req:AuthRequest,res:Response)=>{
    try{
        const name = cleanText(req.body?.name);
        if (badName(name)) {
            return res.status(400).json({ message: "Column name is required (max 100 characters)" });
        }
        const column = await addColumnService(req.params.boardId as string, name!, req.body?.wipLimit);
        return res.status(201).json({
            message:"Column added Successfully",
            data:column
        });
    }catch(err){
        return sendError(res, err);
    }
}

export const renameColumn = async (req:AuthRequest,res:Response)=>{
    try{
        const name = cleanText(req.body?.name);
        if (badName(name)) {
            return res.status(400).json({ message: "Column name is required (max 100 characters)" });
        }
        const column = await renameColumnService(req.params.columnId as string, name!);
        return res.status(200).json({
            message:"Column Renamed Successfully",
            data:column
        })
    }catch(err){
        return sendError(res, err);
    }
}

export const deleteColumn = async (req:AuthRequest, res:Response)=>{
    try{
        await deleteColumnService(req.params.columnId as string, req.params.boardId as string);
        return res.status(200).json({
            message: "Column deleted successfully"
        });
    }catch(err){
        return sendError(res, err);
    }
}
