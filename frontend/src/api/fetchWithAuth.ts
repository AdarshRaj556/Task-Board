import { refreshAccessToken } from "./auth";

export const fetchWithAuth = async (url: string, options: RequestInit = {}): Promise<Response> => {
  let res = await fetch(url, { ...options, credentials: "include" });
  if (res.status === 401) {
    try {
      await refreshAccessToken();
    } catch {
      localStorage.removeItem("userId");
      window.location.href = "/";
      throw new Error("Session expired, please log in again");
    }
    res = await fetch(url, { ...options, credentials: "include" });
  }
  return res;
};
