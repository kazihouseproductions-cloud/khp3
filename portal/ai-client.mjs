// The browser demo build injects its private fetch adapter here too.
export async function aiRequest(actor, path, body, signal) {
  const timeout = AbortSignal.timeout(20000);
  const response = await fetch("/ai/" + path, {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {
      "Content-Type": "application/json",
      ...(actor ? { "X-Demo-User": actor } : {}),
    },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(Error(data.error || "Assistant unavailable"), {
      status: response.status,
      latest: data.latest,
    });
  return data;
}
export const requestKey = () => crypto.randomUUID();
