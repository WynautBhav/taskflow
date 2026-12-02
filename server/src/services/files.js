import { cloudinary, cloudinaryEnabled } from '../config/cloudinary.js';

// Streams an in-memory upload to Cloudinary under taskflow/<boardId>.
export function uploadToCloudinary(buffer, kind, boardId) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `taskflow/${boardId}`, resource_type: 'image', format: kind === 'pdf' ? 'pdf' : undefined },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
    stream.end(buffer);
  });
}

// Best-effort cleanup of stored files; a failure here must never fail the request.
export function destroyFiles(publicIds) {
  if (!cloudinaryEnabled) return;
  for (const id of publicIds.filter(Boolean)) cloudinary.uploader.destroy(id).catch(() => {});
}
