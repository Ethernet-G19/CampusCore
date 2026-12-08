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

