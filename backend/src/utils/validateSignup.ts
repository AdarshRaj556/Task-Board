import {Request} from 'express'

export function validateEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

export function isStrongPassword(password: string): boolean {
    if (typeof password !== "string"){
        throw new Error("password must be string");
    }
    if (password.length < 8){
        throw new Error("Enter atleast 8 character");
    }
    if (password.length > 72){
        throw new Error("password can be at most 72 characters");
    }
    if (!/[A-Z]/.test(password)){
        throw new Error("password include capital letter");
    }
    if (!/[a-z]/.test(password)){
        throw new Error("password include small letter");
    }
    if (!/\d/.test(password)){
        throw new Error("password should contain digit");
    }
    if (!/[@$!%*?&]/.test(password)){
        throw new Error("password should contain special charater");
    }
    return true;
}

const validName = (n: unknown) => typeof n === "string" && n.trim().length >= 2 && n.trim().length <= 50;

const validOptionalName = (n: unknown) => typeof n === "string" && n.trim().length <= 50;

const validateSignup=(req:Request)=>{
    const {firstName, middleName, lastName, email, password}=req.body ?? {};
    if (!validName(firstName)){
        throw new Error("First name must be 2 to 50 characters");
    }
    for (const optional of [middleName, lastName]) {
        if (optional !== undefined && optional !== null && optional !== "" && !validOptionalName(optional)) {
            throw new Error("Middle and last name can be at most 50 characters");
        }
    }
    if (typeof email !== "string" || !validateEmail(email.trim())){
        throw new Error("not valid email");
    }
    isStrongPassword(password);
}

export {validateSignup};
