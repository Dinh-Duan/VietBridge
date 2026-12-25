import Notification from '../models/Notification.js';

export async function createNotification({ userId, type = 'system', title, message, link = '' }) {
  if (!userId || !title || !message) return null;
  try {
    return await Notification.create({
      userId,
      type,
      title: String(title).slice(0, 140),
      message: String(message).slice(0, 400),
      link: String(link).slice(0, 240)
    });
  } catch (err) {
    console.warn('[Notification] Failed to create:', err.message);
    return null;
  }
}
