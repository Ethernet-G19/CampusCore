/**
 * Base HTTP Client for CampusCore REST API.
 * Configured with backend base URL and error handling.
 */

export class ApiError extends Error {
  status: number;
  error: string;
  details?: string[];

  constructor(status: number, error: string, message: string, details?: string[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.error = error;
    this.details = details;
  }
}

// In Next.js client-side, NEXT_PUBLIC_API_URL can be set (e.g. "http://localhost:8080/api/v1").
// If empty, falls back to "/api/v1" which Next.js rewrites to backend.
const DEFAULT_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";

export async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = `${DEFAULT_API_BASE_URL}${cleanEndpoint}`;

  const defaultHeaders: HeadersInit = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
  };

  const config: RequestInit = {
    ...options,
    headers: {
      ...defaultHeaders,
      ...options.headers,
    },
  };

  let response: Response;
  try {
    response = await fetch(url, config);
  } catch (networkError) {
    const errorMsg =
      networkError instanceof Error ? networkError.message : "Network error";
    throw new ApiError(
      0,
      "Connection Failed",
      `Unable to reach backend at ${DEFAULT_API_BASE_URL}. Ensure Spring Boot is running on port 8080. (${errorMsg})`
    );
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return {} as T;
  }

  // Try to parse JSON response
  let data: unknown;
  const contentType = response.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    if (typeof data === "object" && data !== null) {
      const errObj = data as {
        status?: number;
        error?: string;
        message?: string;
        details?: string[];
      };
      throw new ApiError(
        errObj.status || response.status,
        errObj.error || response.statusText,
        errObj.message || `Request failed with status ${response.status}`,
        errObj.details
      );
    }
    throw new ApiError(
      response.status,
      response.statusText,
      typeof data === "string" && data
        ? data
        : `Request failed with status ${response.status}`
    );
  }

  return data as T;
}
