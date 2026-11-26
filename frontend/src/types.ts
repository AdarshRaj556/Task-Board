export type User = {
  id: string;
  email: string;
  firstName: string;
  middleName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
  role: "ADMIN" | "USER";
};

export type Person = {
  id: string;
  firstName: string;
  lastName?: string | null;
  avatarUrl?: string | null;
};

export type Project = {
  id: string;
  name: string;
  description: string;
};

export type Membership = {
  id: string;
  userId: string;
  projectId: string;
  role: string;
  project: Project;
};

export type Member = {
  id: string;
  userId: string;
  role: string;
  user: Person & { email: string };
};

export type Issue = {
  id: string;
  title: string;
  description: string;
  priority: string;
  type: string;
  columnId: string;
  boardId: string;
  assigneeId: string | null;
  dueDate: string | null;
  assignee: Person | null;
  reporter: Person;
};

export type Column = {
  id: string;
  name: string;
  wipLimit: number;
  isFinal: boolean;
  issues: Issue[];
};

export type Board = {
  id: string;
  name: string;
  projectId: string;
  columns: Column[];
};

export type Comment = {
  id: string;
  comment: string;
  createdAt: string;
  user: Person;
};

export type Activity = {
  id: string;
  type: string;
  oldValue: string;
  newValue: string;
  createdAt: string;
};

export type Notification = {
  id: string;
  message: string;
  isRead: boolean;
  createdAt: string;
};
