import mongoose from 'mongoose';

export async function connectDB() {
  const uri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/vietbridge_export';
  console.log(`[MongoDB] Connecting to ${uri.replace(/\/\/[^@]+@/, '//***@')}...`);

  await mongoose.connect(uri, {
    autoIndex: true
  });

  console.log(`[MongoDB] Connected successfully (database: ${mongoose.connection.name})`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}
