import { ObjectId } from 'mongodb';

/**
 * Safely converts a string to a MongoDB ObjectId, returning null if invalid.
 */
export function toObjectId(value: string): ObjectId | null {
  if (!value || !ObjectId.isValid(value)) {
    return null;
  }
  return new ObjectId(value);
}

/**
 * Matches a BetterAuth user document whether stored with an ObjectId _id or string id.
 */
export function buildUserIdFilter(userId: string): Record<string, unknown> {
  const objectId = toObjectId(userId);
  if (objectId) {
    return { $or: [{ _id: objectId }, { id: userId }, { _id: userId }] };
  }
  return { $or: [{ id: userId }, { _id: userId }] };
}
