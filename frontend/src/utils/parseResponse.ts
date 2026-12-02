export const parseResponse = async (res: Response) => {
  let data;
  try {
    data = await res.json();
  } catch {
    // a proxy or crashed server answers with an empty or html body
    throw new Error(res.status >= 500 ? "The server is not responding, please try again in a moment." : "Invalid server response");
  }
  if (!res.ok) {
    throw new Error(data?.message || "Request failed");
  }
  return data;
};
