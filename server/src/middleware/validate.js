import { AppError } from '../utils/AppError.js';

// Validates and replaces req.body / req.query / req.params with the parsed (typed) values.
// A failure becomes a 400 with `errors: { field: message }`.
export const validate = (schemas) => (req, _res, next) => {
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (!result.success) {
      const errors = {};
      for (const issue of result.error.issues) {
        const field = issue.path.join('.') || part;
        if (!(field in errors)) errors[field] = issue.message;
      }
      return next(new AppError(400, Object.values(errors)[0], errors));
    }
    if (part === 'query') Object.defineProperty(req, 'query', { value: result.data, writable: true });
    else req[part] = result.data;
  }
  next();
};
