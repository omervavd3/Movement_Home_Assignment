/**
 * Errors the application throws on purpose. Their message is safe to show
 * to the client; the error handler maps each one to its HTTP status.
 * Anything that is NOT an AppError is treated as unexpected and becomes a
 * generic 500.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Extra client-safe information, e.g. field-level validation errors. */
    readonly details?: unknown,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: unknown) {
    super(400, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You are not allowed to perform this action') {
    super(403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(429, message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', details?: unknown) {
    super(409, message, details);
  }
}
