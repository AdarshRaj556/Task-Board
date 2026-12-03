import express, { Request, Response, NextFunction } from 'express';
import { cookieParser } from './middlewares/cookieParser';
const app = express();
app.set("trust proxy", 1); // behind Render / Vercel
app.use(express.json());
app.use(cookieParser);

// a null byte in the url makes postgres throw, so refuse it early
app.use((req: Request, res: Response, next: NextFunction) => {
  let path = req.path;
  try { path = decodeURIComponent(path); } catch { return res.status(400).json({ message: "Bad url" }); }
  if (path.includes("\u0000")) return res.status(400).json({ message: "Bad url" });
  next();
});
import { authRouter } from './routes/auth';
import { adminRouter } from './routes/admin';
import { profileRouter } from './routes/profile';
import { projectRouter } from './routes/project';
import { boardRouter } from './routes/board';
import { issueRouter } from './routes/issue';
import { commentRouter } from './routes/comments';
import { notificationRouter } from './routes/notification';
app.use("/",authRouter,profileRouter,adminRouter);
app.use("/project",projectRouter);
app.use("/project/board",boardRouter);
app.use("/project/board/issue",issueRouter);
app.use("/project/board/comment/:projectId",commentRouter);
app.use("/notifications",notificationRouter);

// anything that reached here has no route
app.use((req: Request, res: Response) => {
  res.status(404).json({ message: "Route not found" });
});

// body-parser errors (bad json, too large) and anything unexpected
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON body" });
  if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ message: "Image must be 2 MB or smaller" });
  if (err.type === "entity.too.large") return res.status(413).json({ message: "Request body too large" });
  console.error(err);
  res.status(500).json({ message: "Internal Server Error" });
});

export { app };