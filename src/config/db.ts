import { Collection, Db, MongoClient } from 'mongodb';
import { env } from './env.js';
import type {
  CategoryDocument,
  ListingDocument,
  NotificationDocument,
  OrderDocument,
  PaymentDocument,
  ReviewDocument,
  SellerApplicationDocument,
  UserDocument,
} from '../types/domain.js';

export const mongoClient = new MongoClient(env.mongodbUri, {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 5000,
});

export const db: Db = mongoClient.db(env.mongodbDbName);

let isConnected = false;
let connectPromise: Promise<Db> | null = null;
let indexesEnsured = false;

/**
 * Connects the shared MongoClient singleton (safe for both long-running and serverless environments).
 */
export async function connectToDatabase(): Promise<Db> {
  if (isConnected) {
    return db;
  }

  if (!connectPromise) {
    connectPromise = mongoClient
      .connect()
      .then(() => {
        isConnected = true;
        void ensureDatabaseIndexes().catch((err) => {
          console.warn('[Index Ensure Warning]:', (err as Error).message);
        });
        return db;
      })
      .catch((error) => {
        connectPromise = null;
        throw error;
      });
  }

  return connectPromise;
}

/**
 * Returns typed MongoDB collection handles for all Bechedaw.com collections.
 */
export function getCollections() {
  return {
    users: db.collection<UserDocument>('users'),
    categories: db.collection<CategoryDocument>('categories'),
    listings: db.collection<ListingDocument>('listings'),
    orders: db.collection<OrderDocument>('orders'),
    payments: db.collection<PaymentDocument>('payments'),
    reviews: db.collection<ReviewDocument>('reviews'),
    sellerApplications: db.collection<SellerApplicationDocument>('sellerApplications'),
    notifications: db.collection<NotificationDocument>('notifications'),
  };
}

/**
 * Creates indexes required for marketplace search, uniqueness guarantees, and analytics queries.
 */
export async function ensureDatabaseIndexes(): Promise<void> {
  if (indexesEnsured) {
    return;
  }

  const collections = getCollections();

  await Promise.all([
    collections.categories.createIndex({ name: 1 }, { unique: true }),
    collections.categories.createIndex({ isActive: 1 }),

    collections.listings.createIndex({ title: 'text', description: 'text' }),
    collections.listings.createIndex({ status: 1, createdAt: -1 }),
    collections.listings.createIndex({ categoryId: 1, status: 1 }),
    collections.listings.createIndex({ sellerId: 1, status: 1 }),
    collections.listings.createIndex({ price: 1 }),
    collections.listings.createIndex({ views: -1 }),
    collections.listings.createIndex({ isFeatured: 1, status: 1 }),

    collections.orders.createIndex({ buyerId: 1, createdAt: -1 }),
    collections.orders.createIndex({ sellerId: 1, createdAt: -1 }),
    collections.orders.createIndex({ listingId: 1 }),
    collections.orders.createIndex({ status: 1, paymentStatus: 1 }),

    collections.payments.createIndex({ transactionId: 1 }, { unique: true }),
    collections.payments.createIndex({ orderId: 1 }),
    collections.payments.createIndex({ status: 1 }),

    collections.reviews.createIndex({ orderId: 1 }, { unique: true }),
    collections.reviews.createIndex({ sellerId: 1, createdAt: -1 }),
    collections.reviews.createIndex({ listingId: 1 }),

    collections.sellerApplications.createIndex({ userId: 1, createdAt: -1 }),
    collections.sellerApplications.createIndex({ status: 1 }),

    collections.notifications.createIndex({ userId: 1, createdAt: -1 }),
  ]);

  indexesEnsured = true;
}

export function getCollection<T extends Document>(name: string): Collection<T> {
  return db.collection<T>(name);
}
