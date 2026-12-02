import { parseResponse } from "../utils/parseResponse";

// fetch itself throws (not a response) when the server cannot be reached
async function send(url: string, body?: object) {
  try {
    return await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Cannot reach the server. Check your connection and try again.");
  }
}

export const loginUser = async (email: string, password: string) => {
  return parseResponse(await send("/api/login", { email, password }));
};

export const signUpUser = async (firstName: string, middleName: string, lastName: string, email: string, password: string) => {
  return parseResponse(await send("/api/signup", { email, password, firstName, middleName, lastName }));
};

export const refreshAccessToken = async () => {
  const res = await fetch("/api/refresh", { method: "POST", credentials: "include" });
  if (!res.ok) {
    throw new Error("Refresh token Expired");
  }
  return await res.json();
};
