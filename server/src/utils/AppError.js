// An error with an HTTP status that the central error handler turns into a JSON response.
// `errors` is an optional { field: message } map (used for 400 validation failures).
export class AppError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export const notFound = (what = 'Resource') => new AppError(404, `${what} not found`);
