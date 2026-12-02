import multer from 'multer';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_MIME = { 'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'application/pdf': 'pdf' };
export const MAX_BYTES = 5 * 1024 * 1024;

// Attachments are held in memory (never written to the server disk) and streamed to Cloudinary.
export const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) return cb(new AppError(415, 'Only JPG, PNG, WEBP or PDF files are allowed'));
    cb(null, true);
  },
}).single('file');

// Checks the file's first bytes so a renamed .exe cannot pass as a .png.
export function sniffMatches(buffer, mimetype) {
  const b = buffer.subarray(0, 12);
  if (mimetype === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mimetype === 'image/png') return b.toString('hex', 0, 8) === '89504e470d0a1a0a';
  if (mimetype === 'image/webp') return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  if (mimetype === 'application/pdf') return b.toString('ascii', 0, 5) === '%PDF-';
  return false;
}
