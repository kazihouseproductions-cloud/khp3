export type ServerRole = "Admin" | "Executive" | "Member";
export interface ServerMember {
  id: string;
  username: string;
  name: string;
  role: ServerRole;
  active: boolean;
  mustChangePassword: boolean;
  revision: number;
  jobTitle?: string | null;
  email?: string | null;
  photoUrl?: string | null;
}
export class ApiError extends Error {
  status: number;
  code: string;
  actorId?: string;
  constructor(status: number, code: string, message: string, actorId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.actorId = actorId;
  }
}
type Command = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  actorId?: string;
  signal?: AbortSignal;
};
export const backendEnabled = process.env.NEXT_PUBLIC_KHP_BACKEND === "true";

export function createServerApi(fetcher: typeof fetch = (...args) => fetch(...args)) {
  async function send<T>(path: string, init: RequestInit): Promise<T> {
    const response = await fetcher(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
    });
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const error = new ApiError(
        response.status,
        data?.code || "",
        data?.message ||
          data?.error ||
          data?.detail ||
          data?.title ||
          `The server could not complete this request (HTTP ${response.status}).`,
        data?.actorId,
      );
      if (
        typeof window !== "undefined" &&
        (error.status === 401 ||
          error.code === "password_change_required" ||
          error.code === "actor_changed") &&
        path !== "/api/v1/me" &&
        path !== "/auth/login"
      )
        window.dispatchEvent(new Event("khp:server-session"));
      throw error;
    }
    return data as T;
  }
  return {
    async request<T>(
      path: string,
      { method = "GET", body, signal, actorId }: Command = {},
    ): Promise<T> {
      if (!/^\/(auth|api\/v1)\//.test(path) || path.includes("\\"))
        throw new Error("Choose an application API route.");
      const headers = new Headers({ Accept: "application/json" });
      if (method !== "GET") {
        const { token } = await send<{ token: string }>("/auth/csrf", { method: "GET", signal });
        headers.set("X-CSRF-Token", token);
        if (actorId) headers.set("X-KHP-Actor", actorId);
        if (body !== undefined) headers.set("Content-Type", "application/json");
      }
      return send<T>(path, {
        method,
        headers,
        signal,
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    },
  };
}
export const serverApi = createServerApi();
export type ServerSession =
  | { kind: "login" }
  | { kind: "password"; actorId: string }
  | { kind: "ready"; member: ServerMember };
export async function sessionState(api = serverApi, signal?: AbortSignal): Promise<ServerSession> {
  try {
    const member = await api.request<ServerMember>("/api/v1/me", { signal });
    return member.mustChangePassword
      ? { kind: "password", actorId: member.id }
      : { kind: "ready", member };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { kind: "login" };
    if (error instanceof ApiError && error.code === "password_change_required" && error.actorId)
      return { kind: "password", actorId: error.actorId };
    throw error;
  }
}
export function errorText(error: unknown) {
  return error instanceof TypeError
    ? "Could not reach the server. Check your connection and try again."
    : error instanceof Error
      ? error.message
      : "The request failed. Please try again.";
}
