import { getCollections } from '../../config/db.js';
import type { NotificationDocument } from '../../types/domain.js';
import { toObjectId } from '../../utils/objectId.js';

export interface CreateNotificationInput {
  userId: string;
  title: string;
  message: string;
  type: NotificationDocument['type'];
  link?: string;
}

/**
 * Inserts an in-app notification for a target user without blocking the main workflow on failure.
 */
export async function createNotification(input: CreateNotificationInput): Promise<void> {
  try {
    const { notifications } = getCollections();
    await notifications.insertOne({
      userId: input.userId,
      title: input.title,
      message: input.message,
      type: input.type,
      isRead: false,
      link: input.link,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error('[Notification Error]:', (error as Error).message);
  }
}

export async function getUserNotifications(userId: string, limit = 20) {
  const { notifications } = getCollections();
  const [items, unreadCount] = await Promise.all([
    notifications.find({ userId }).sort({ createdAt: -1 }).limit(limit).toArray(),
    notifications.countDocuments({ userId, isRead: false }),
  ]);

  return { items, unreadCount };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const objectId = toObjectId(notificationId);
  if (!objectId) {
    return false;
  }

  const { notifications } = getCollections();
  const result = await notifications.updateOne(
    { _id: objectId, userId },
    { $set: { isRead: true } },
  );
  return result.matchedCount > 0;
}

export async function markAllNotificationsRead(userId: string) {
  const { notifications } = getCollections();
  await notifications.updateMany({ userId, isRead: false }, { $set: { isRead: true } });
}
