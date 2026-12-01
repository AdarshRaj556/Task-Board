import { Request, Response, NextFunction } from "express";

// reads the Cookie header into req.cookies; a broken cookie is skipped instead of crashing the request
const cookieParser = (req: Request, res: Response, next: NextFunction) => {
  const cookies: Record<string, string> = {};
  const header = req.headers?.cookie;
  if (header) {
    for (const part of header.split(";")) {
      const eq = part.indexOf("=");
      if (eq === -1) continue;
      const key = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      try {
        cookies[key] = decodeURIComponent(value);
      } catch {
        // ignore cookies that are not valid url encoding
      }
    }
  }
  (req as any).cookies = cookies;
  next();
};

export { cookieParser };
