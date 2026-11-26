import type { Person } from "../types";

export function fullName(p: Pick<Person, "firstName" | "lastName">) {
  return p.lastName ? `${p.firstName} ${p.lastName}` : p.firstName;
}

export function roleLabel(role: string) {
  if (role === "GLOBAL_ADMIN") return "Owner";
  if (role === "PROJECT_ADMIN") return "Admin";
  if (role === "PROJECT_VIEWER") return "Viewer";
  return "Member";
}

export function canManage(role: string | null) {
  return role === "GLOBAL_ADMIN" || role === "PROJECT_ADMIN";
}

export function canEdit(role: string | null) {
  return role !== null && role !== "PROJECT_VIEWER";
}

// old comments were saved as html, so strip tags before showing them
export function plainText(text: string) {
  return text.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

export function formatDate(value: string) {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong";
}
