import mongoose from 'mongoose';
import { env } from './env.js';

let memoryServer = null;

// Connects to MONGO_URI, or to an in-memory MongoDB for local dev and tests.
export async function connectDB() {
  let uri = env.mongoUri;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri('taskflow');
    if (!env.isTest) console.log('[db] MONGO_URI not set, using in-memory MongoDB (data resets on restart)');
  }
  await mongoose.connect(uri);
  if (!env.isTest) console.log('[db] connected');
  return uri;
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
}
