export class AppError extends Error {
  public readonly statusCode: number;
  public readonly detail: string;
  public readonly softReject?: boolean;

  constructor(statusCode: number, detail: string, options?: { softReject?: boolean }) {
    super(detail);
    this.statusCode = statusCode;
    this.detail = detail;
    if (options?.softReject) {
      this.softReject = true;
    }
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
