import type { McpServer } from "@modelcontextprotocol/server";

export const env: Env = {
  GRAPH_ENDPOINT: "https://api.example.test/graph",
  MCP_AUTH_TOKEN: "mcp-token",
  ADMIN_USERNAME: "admin",
  ADMIN_PASSWORD: "secret",
};

export type GraphQLBody = {
  query: string;
  variables?: unknown;
};

export type FetchCall = {
  body: GraphQLBody;
  authorization: string | undefined;
};

export function graphqlBody(init?: RequestInit): GraphQLBody {
  if (typeof init?.body !== "string") {
    throw new Error("expected JSON string body");
  }
  return JSON.parse(init.body) as GraphQLBody;
}

export function authorizationOf(init?: RequestInit): string | undefined {
  return new Headers(init?.headers).get("authorization") ?? undefined;
}

export function jsonResponse(data: unknown, errors?: unknown): Response {
  return new Response(JSON.stringify(errors ? { data, errors } : { data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

export function recordedFetch(handler: (call: FetchCall, calls: FetchCall[]) => Response) {
  const calls: FetchCall[] = [];
  const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const call = {
      body: graphqlBody(init),
      authorization: authorizationOf(init),
    };
    calls.push(call);
    return handler(call, calls);
  };
  return { calls, fetchImpl };
}

export function futureExpiry(): string {
  return new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
}

export function pastExpiry(): string {
  return new Date(Date.now() - 60_000).toISOString();
}

export type RegisteredTool = {
  description?: string;
  handler: (
    args: unknown,
    ctx: unknown,
  ) => Promise<{ content: { type: string; text: string }[]; isError?: boolean }>;
};

export function registeredTools(server: McpServer): Record<string, RegisteredTool> {
  return (server as unknown as { _registeredTools: Record<string, RegisteredTool> })._registeredTools;
}

export const preparedUpload = {
  file_key: "large file.png",
  upload_url: "https://example.com/large%20file.png?X-Amz-Signature=keep-this&X-Amz-Expires=900",
  public_url: "https://example.com/large%20file.png",
  method: "PUT",
  headers: {
    "Content-Type": "image/png",
    "Cache-Control": "max-age=31536000",
    "x-amz-acl": "public-read",
  },
  expires_at: "2026-09-05T12:34:56Z",
};
