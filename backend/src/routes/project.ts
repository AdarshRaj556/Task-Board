import express  from "express"
import { AuthRequest } from "../types/authRequest";
import { Response } from "express";
import { userAuth } from "../middlewares/userAuth";
import {prisma} from "../prisma";
import { cleanText } from "../utils/validate";
const projectRouter=express.Router();


projectRouter.get("/allMember/:projectId",userAuth, async (req:AuthRequest,res:Response)=>{
    try{
        const userId=req.user!.id;
        const projectId= req.params.projectId as string;

        const isMember= await prisma.projectMember.findUnique({
            where:{
                userId_projectId:{
                    userId,
                    projectId
                }
            }
        })
        if(!isMember){
            return res.status(404).json({
                message:"Not Member of this project "
            })
        }
        const projectMember= await prisma.projectMember.findMany({
            where:{
                projectId:projectId
            },
            include:{
                user:{
                    select:{
                        email:true,
                        firstName:true,
                        middleName:true,
                        lastName:true,
                        avatarUrl:true,
                        id:true,  
                    }
                }
            }
        })
    
        return res.status(200).json({
            data:projectMember
        })
    }catch(err:any){
        res.status(404).json({
            message:"Members not found"
        })
    }
})

projectRouter.patch("/update/:projectId", userAuth, async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user!.id;
        const { projectId } = req.params;
        const member = await prisma.projectMember.findUnique({
            where: { userId_projectId: { userId, projectId: projectId as string } }
        });
        if (!member || (member.role !== "GLOBAL_ADMIN" && member.role !== "PROJECT_ADMIN")) {
            return res.status(403).json({ message: "Not authorized" });
        }
        const { name, description } = req.body;
        if (name !== undefined && !cleanText(name)) {
            return res.status(400).json({ message: "Name cannot be empty" });
        }
        if (description !== undefined && typeof description !== "string") {
            return res.status(400).json({ message: "Description must be text" });
        }
        const updated = await prisma.project.update({
            where: { id: projectId as string },
            data: { ...(name !== undefined && { name: name.trim() }), ...(description !== undefined && { description }) }
        });
        return res.status(200).json({ data: updated });
    } catch (err: any) {
        if (err.code === "P2002") {
            return res.status(400).json({ message: "A project with this name already exists" });
        }
        return res.status(500).json({ message: "Internal Server Error" });
    }
});

export {projectRouter}