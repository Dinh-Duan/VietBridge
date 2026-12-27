import mongoose from 'mongoose';

let memoryServer = null;

async function startMemoryDB() {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  memoryServer = await MongoMemoryServer.create({
    instance: { dbName: 'vietbridge_export' }
  });
  const uri = memoryServer.getUri();
  console.log(`[MongoDB] Started in-memory MongoDB at ${uri}`);
  return uri;
}

export async function connectDB() {
  const useMemory = process.env.USE_MEMORY_DB === 'true';

  if (useMemory) {
    const uri = await startMemoryDB();
    await mongoose.connect(uri, { autoIndex: true });
    console.log(`[MongoDB] Connected successfully (database: ${mongoose.connection.name}, in-memory)`);
    return mongoose.connection;
  }

  const uri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/vietbridge_export';
  const isLocal = /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(uri);
  const canFallback = process.env.NODE_ENV !== 'production' && isLocal;

  console.log(`[MongoDB] Connecting to ${uri.replace(/\/\/[^@]+@/, '//***@')}...`);

  try {
    await mongoose.connect(uri, {
      autoIndex: true,
      ...(canFallback ? { serverSelectionTimeoutMS: 3000 } : {})
    });
  } catch (err) {
    if (!canFallback) {
      throw err;
    }
    console.warn(`[MongoDB] Local connection failed (${err.message}). Falling back to in-memory MongoDB for dev...`);
    const fallbackUri = await startMemoryDB();
    await mongoose.connect(fallbackUri, { autoIndex: true });
  }

  console.log(`[MongoDB] Connected successfully (database: ${mongoose.connection.name})`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
