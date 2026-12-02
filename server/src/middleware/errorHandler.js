import mongoose from 'mongoose';
import multer from 'multer';
import { env } from '../config/env.js';

export const notFoundRoute = (req, res) => {
  res.status(404).json({ message: `No route for ${req.method} ${req.originalUrl}` });
};

// The single place where errors become HTTP responses: `{ message, errors? }`.
export const errorHandler = (err, req, res, _next) => {
  let status = err.status || 500;
  let message = err.message || 'Something went wrong';
  let errors = err.errors && !(err instanceof mongoose.Error.ValidationError) ? err.errors : undefined;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    errors = Object.fromEntries(Object.values(err.errors).map((e) => [e.path, e.message]));
    message = Object.values(errors)[0] || 'Invalid data';
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid ${err.path}`;
  } else if (err?.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    message = field === 'email' ? 'An account with this email already exists' : `That ${field} is already taken`;
  } else if (err instanceof multer.MulterError) {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large. The limit is 5 MB' : err.message;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON';
  }

  if (status >= 500) {
    console.error('[error]', req.method, req.originalUrl, err);
    if (env.isProd) message = 'Something went wrong on our side';
  }
  res.status(status).json({ message, ...(errors ? { errors } : {}) });
};
