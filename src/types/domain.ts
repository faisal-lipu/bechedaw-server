import { ObjectId } from 'mongodb';

export type UserRole = 'admin' | 'user' | 'seller';
export type SellerStatus = 'pending' | 'approved' | 'rejected';
export type ListingCondition = 'new' | 'like-new' | 'used' | 'refurbished';
export type ListingStatus = 'pending' | 'approved' | 'rejected' | 'sold' | 'active';
export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded';
export type PaymentStatus = 'unpaid' | 'paid' | 'failed' | 'refunded';
export type PaymentRecordStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface UserDocument {
  _id: ObjectId | string;
  id?: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  profileImage?: string;
  phone?: string;
  address?: string;
  role: UserRole;
  sellerStatus?: SellerStatus | null;
  businessName?: string;
  businessDescription?: string;
  isBanned: boolean;
  wishlist: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryDocument {
  _id?: ObjectId;
  name: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: Date;
}

export interface ListingDocument {
  _id?: ObjectId;
  title: string;
  description: string;
  images: string[];
  price: number;
  categoryId: ObjectId;
  condition: ListingCondition;
  location: string;
  sellerId: string;
  status: ListingStatus;
  isFeatured: boolean;
  views: number;
  isDeleted?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderDocument {
  _id?: ObjectId;
  buyerId: string;
  sellerId: string;
  listingId: ObjectId;
  amount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  shippingAddress: {
    fullName: string;
    phone: string;
    street: string;
    city: string;
    postalCode?: string;
  };
  listingSnapshot?: {
    title: string;
    image: string;
    price: number;
    condition: ListingCondition;
    location: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentDocument {
  _id?: ObjectId;
  orderId: ObjectId;
  transactionId: string;
  amount: number;
  method: 'sslcommerz' | 'stripe';
  status: PaymentRecordStatus;
  gatewayResponse: Record<string, unknown>;
  createdAt: Date;
}

export interface ReviewDocument {
  _id?: ObjectId;
  orderId: ObjectId;
  reviewerId: string;
  sellerId: string;
  listingId: ObjectId;
  rating: number;
  comment: string;
  createdAt: Date;
}

export interface SellerApplicationDocument {
  _id?: ObjectId;
  userId: string;
  businessName: string;
  businessDescription: string;
  nidOrDocument: string;
  status: ApplicationStatus;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
}

export interface NotificationDocument {
  _id?: ObjectId;
  userId: string;
  title: string;
  message: string;
  type: 'order' | 'payment' | 'listing' | 'seller' | 'price_drop' | 'system';
  isRead: boolean;
  link?: string;
  createdAt: Date;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  sellerStatus: SellerStatus | null;
  isBanned: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
