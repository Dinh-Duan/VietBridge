import Notification from '../models/Notification.js';

export async function createNotification({
  userId,
  type = 'system',
  title,
  message,
  link = '',
  dedupeKey = undefined,
  simulateWriteError = false
}) {
  if (!userId || !title || !message) return null;
  const cleanDedupeKey = typeof dedupeKey === 'string' && dedupeKey.trim() ? dedupeKey.trim().slice(0, 160) : undefined;
  const payload = {
    userId,
    type,
    title: String(title).slice(0, 140),
    message: String(message).slice(0, 400),
    link: String(link).slice(0, 240),
    ...(cleanDedupeKey ? { dedupeKey: cleanDedupeKey } : {})
  };

  try {
    if (simulateWriteError && process.env.ENABLE_CHECKOUT_TEST_HOOKS === 'true') {
      throw new Error('Simulated Notification DB write failure');
    }
    if (cleanDedupeKey) {
      return await Notification.findOneAndUpdate(
        { dedupeKey: cleanDedupeKey },
        { $setOnInsert: payload },
        { upsert: true, new: true }
      );
    }
    return await Notification.create(payload);
  } catch (err) {
    if (cleanDedupeKey && err?.code === 11000) {
      try {
        return await Notification.findOne({ dedupeKey: cleanDedupeKey });
      } catch {
        return null;
      }
    }
    console.warn('[Notification] Failed to create:', err.message);
    return null;
  }
}
