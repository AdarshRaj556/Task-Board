// small helpers for checking request bodies
export const isText = (v: unknown): v is string => typeof v === "string";

export function cleanText(v: unknown): string | null {
    return isText(v) && v.trim() ? v.trim() : null;
}

export function parseDate(v: unknown): Date | null | undefined {
    // undefined = not sent, null = cleared, Date = ok, NaN date = bad (caller checks)
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    const d = new Date(v as string);
    return isNaN(d.getTime()) ? new Date(NaN) : d;
}

export const LIMITS = { title: 200, description: 5000, comment: 5000, name: 100 };
