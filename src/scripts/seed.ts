import { ObjectId } from 'mongodb';
import { auth } from '../config/auth.js';
import { connectToDatabase, getCollections, mongoClient } from '../config/db.js';
import type { ListingCondition, ListingStatus, SellerStatus, UserRole } from '../types/domain.js';

interface SeedUserSpec {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  sellerStatus: SellerStatus | null;
  profileImage: string;
  phone: string;
  address: string;
  businessName?: string;
  businessDescription?: string;
}

async function ensureUser(spec: SeedUserSpec): Promise<string> {
  const { users } = getCollections();
  let existing = await users.findOne({ email: spec.email });

  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        name: spec.name,
        email: spec.email,
        password: spec.password,
        image: spec.profileImage,
      },
    });
    existing = await users.findOne({ email: spec.email });
  }

  if (!existing) {
    throw new Error(`Failed to seed user ${spec.email}`);
  }

  await users.updateOne(
    { _id: existing._id },
    {
      $set: {
        role: spec.role,
        sellerStatus: spec.sellerStatus,
        profileImage: spec.profileImage,
        phone: spec.phone,
        address: spec.address,
        businessName: spec.businessName || '',
        businessDescription: spec.businessDescription || '',
        isBanned: false,
        updatedAt: new Date(),
      },
      $setOnInsert: {
        wishlist: [],
      },
    },
  );

  return existing.id || String(existing._id);
}

async function seedDatabase() {
  await connectToDatabase();
  const { categories, listings, orders, payments, reviews, sellerApplications } =
    getCollections();

  console.log('Seeding users...');
  const adminId = await ensureUser({
    name: 'Bechedaw Admin',
    email: 'admin@bechedaw.com',
    password: 'Admin123',
    role: 'admin',
    sellerStatus: null,
    profileImage: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400',
    phone: '01711000001',
    address: 'Banani, Dhaka',
  });

  const sellerId = await ensureUser({
    name: 'Tariq Mahmud',
    email: 'seller@bechedaw.com',
    password: 'Seller123',
    role: 'seller',
    sellerStatus: 'approved',
    profileImage: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400',
    phone: '01711000002',
    address: 'Dhanmondi, Dhaka',
    businessName: 'Dhaka PreLoved Hub',
    businessDescription:
      'Verified community seller specializing in pre-owned electronics, gadgets, and home office essentials.',
  });

  const pendingSellerId = await ensureUser({
    name: 'Nusrat Jahan',
    email: 'pending.seller@bechedaw.com',
    password: 'Seller123',
    role: 'seller',
    sellerStatus: 'pending',
    profileImage: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400',
    phone: '01711000003',
    address: 'Nasirabad, Chattogram',
    businessName: 'PortCity Vintage',
    businessDescription: 'Curated second-hand books, decor, and fashion pieces.',
  });

  const buyerId = await ensureUser({
    name: 'Arafat Hossain',
    email: 'buyer@bechedaw.com',
    password: 'Buyer123',
    role: 'user',
    sellerStatus: null,
    profileImage: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400',
    phone: '01711000004',
    address: 'Uttara, Dhaka',
  });

  console.log('Seeding categories...');
  const categorySpecs = [
    {
      name: 'Electronics',
      description: 'Pre-owned smartphones, laptops, cameras, audio gear, and accessories.',
      image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800',
    },
    {
      name: 'Furniture',
      description: 'Solid wood desks, ergonomic chairs, sofas, and apartment essentials.',
      image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=800',
    },
    {
      name: 'Vehicles',
      description: 'Well-maintained bicycles, motorcycles, scooters, and car accessories.',
      image: 'https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?w=800',
    },
    {
      name: 'Books',
      description: 'Academic textbooks, fiction, programming guides, and rare collectibles.',
      image: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?w=800',
    },
    {
      name: 'Fashion',
      description: 'Watches, sneakers, jackets, bags, and gently worn wardrobe pieces.',
      image: 'https://images.unsplash.com/photo-1445205170230-053b83016050?w=800',
    },
    {
      name: 'Home Appliances',
      description: 'Coffee makers, air purifiers, microwave ovens, and kitchen appliances.',
      image: 'https://images.unsplash.com/photo-1556911220-bff31c812dba?w=800',
    },
  ];

  const categoryIds: Record<string, ObjectId> = {};
  for (const cat of categorySpecs) {
    const existingCat = await categories.findOne({ name: cat.name });
    if (existingCat?._id) {
      categoryIds[cat.name] = existingCat._id;
    } else {
      const inserted = await categories.insertOne({
        ...cat,
        isActive: true,
        createdAt: new Date(),
      });
      categoryIds[cat.name] = inserted.insertedId;
    }
  }

  console.log('Seeding listings...');
  const existingListingCount = await listings.countDocuments({});
  if (existingListingCount === 0) {
    const now = Date.now();
    const listingSpecs: Array<{
      title: string;
      description: string;
      images: string[];
      price: number;
      categoryName: string;
      condition: ListingCondition;
      location: string;
      status: ListingStatus;
      isFeatured: boolean;
      views: number;
      daysAgo: number;
    }> = [
      {
        title: 'iPhone 13 (128GB) Midnight — Battery 89%',
        description:
          'Used carefully with screen protector and case since day one. True Tone, Face ID, and all cameras work flawlessly. Original box included.',
        images: ['https://images.unsplash.com/photo-1632661674596-df8be070a5c5?w=900'],
        price: 28500,
        categoryName: 'Electronics',
        condition: 'used',
        location: 'Dhanmondi, Dhaka',
        status: 'approved',
        isFeatured: true,
        views: 245,
        daysAgo: 12,
      },
      {
        title: 'MacBook Air M1 (8GB / 256GB) Space Gray',
        description:
          'Clean MacBook Air M1 with 92% battery health and original 30W charger. Zero dents or screen scratches, ideal for students and developers.',
        images: ['https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=900'],
        price: 68000,
        categoryName: 'Electronics',
        condition: 'like-new',
        location: 'Banani, Dhaka',
        status: 'approved',
        isFeatured: true,
        views: 312,
        daysAgo: 10,
      },
      {
        title: 'Sony WH-1000XM4 Noise Cancelling Headphones',
        description:
          'Refurbished and tested Sony XM4 wireless headphones with carry case and USB-C cable. Crisp sound and strong ANC.',
        images: ['https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=900'],
        price: 16500,
        categoryName: 'Electronics',
        condition: 'refurbished',
        location: 'Uttara, Dhaka',
        status: 'approved',
        isFeatured: true,
        views: 174,
        daysAgo: 9,
      },
      {
        title: 'Ergonomic Mesh Home Office Chair',
        description:
          'Adjustable lumbar support, breathable mesh back, and smooth rolling casters. Used for 6 months in a smoke-free home office.',
        images: ['https://images.unsplash.com/photo-1580480055273-228ff5388ef8?w=900'],
        price: 9500,
        categoryName: 'Furniture',
        condition: 'like-new',
        location: 'Mirpur, Dhaka',
        status: 'approved',
        isFeatured: true,
        views: 128,
        daysAgo: 8,
      },
      {
        title: 'Solid Teak Wood Study Desk (4ft x 2ft)',
        description:
          'Sturdy handcrafted teak wood study table with two drawers. Minor natural wear, freshly polished and ready for pickup.',
        images: ['https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?w=900'],
        price: 11200,
        categoryName: 'Furniture',
        condition: 'used',
        location: 'Sylhet Sadar, Sylhet',
        status: 'approved',
        isFeatured: false,
        views: 89,
        daysAgo: 7,
      },
      {
        title: 'Trek FX 2 Disc Hybrid City Bicycle',
        description:
          'Lightweight aluminum frame, hydraulic disc brakes, 18-speed Shimano drivetrain. Serviced last month.',
        images: ['https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=900'],
        price: 29000,
        categoryName: 'Vehicles',
        condition: 'used',
        location: 'Gulshan, Dhaka',
        status: 'approved',
        isFeatured: true,
        views: 196,
        daysAgo: 6,
      },
      {
        title: 'Clean Code + Designing Data-Intensive Applications Bundle',
        description:
          'Two essential software engineering hardcovers in excellent condition with no highlighting or torn pages.',
        images: ['https://images.unsplash.com/photo-1532012197267-da84d127e765?w=900'],
        price: 2200,
        categoryName: 'Books',
        condition: 'like-new',
        location: 'Mohammadpur, Dhaka',
        status: 'approved',
        isFeatured: false,
        views: 140,
        daysAgo: 5,
      },
      {
        title: 'Fujifilm X-T30 Mirrorless Camera + 18-55mm Lens',
        description:
          'Low shutter count (~4,500), sharp kit lens, two batteries, and strap included. Great for street and travel photography.',
        images: ['https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=900'],
        price: 58500,
        categoryName: 'Electronics',
        condition: 'like-new',
        location: 'GEC Circle, Chattogram',
        status: 'approved',
        isFeatured: true,
        views: 218,
        daysAgo: 4,
      },
      {
        title: 'DeLonghi Espresso & Cappuccino Maker',
        description:
          'Compact 15-bar espresso machine with milk frother wand. Descaled and thoroughly cleaned.',
        images: ['https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=900'],
        price: 13800,
        categoryName: 'Home Appliances',
        condition: 'used',
        location: 'Banani, Dhaka',
        status: 'approved',
        isFeatured: false,
        views: 94,
        daysAgo: 3,
      },
      {
        title: 'Seiko 5 Automatic Stainless Steel Watch',
        description:
          'Classic mechanical timepiece keeping accurate time. Original bracelet with extra links included.',
        images: ['https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=900'],
        price: 12500,
        categoryName: 'Fashion',
        condition: 'like-new',
        location: 'Rajshahi Sadar, Rajshahi',
        status: 'approved',
        isFeatured: false,
        views: 112,
        daysAgo: 3,
      },
      {
        title: 'Philips Air Purifier Series 1000i',
        description:
          'HEPA filter replaced two months ago. Quiet sleep mode, ideal for bedrooms up to 350 sq ft.',
        images: ['https://images.unsplash.com/photo-1585771724684-38269d6639fd?w=900'],
        price: 14900,
        categoryName: 'Home Appliances',
        condition: 'refurbished',
        location: 'Khulna Sadar, Khulna',
        status: 'approved',
        isFeatured: false,
        views: 76,
        daysAgo: 2,
      },
      {
        title: 'Leather Messenger Laptop Bag (15.6 inch)',
        description:
          'Brand new unused full-grain leather messenger bag received as a gift. Padded laptop sleeve and brass buckles.',
        images: ['https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=900'],
        price: 4500,
        categoryName: 'Fashion',
        condition: 'new',
        location: 'Dhanmondi, Dhaka',
        status: 'approved',
        isFeatured: false,
        views: 68,
        daysAgo: 2,
      },
      {
        title: 'Keychron K2 Mechanical Keyboard (Brown Switches)',
        description:
          'Wireless/wired 75% mechanical keyboard with warm white backlight and Mac/Windows keycaps.',
        images: ['https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=900'],
        price: 5900,
        categoryName: 'Electronics',
        condition: 'like-new',
        location: 'Mirpur, Dhaka',
        status: 'pending',
        isFeatured: false,
        views: 15,
        daysAgo: 1,
      },
      {
        title: 'Kindle Paperwhite 11th Gen (8GB)',
        description:
          'Waterproof 6.8" glare-free display with warm light. Includes magnetic flip cover.',
        images: ['https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=900'],
        price: 10500,
        categoryName: 'Electronics',
        condition: 'like-new',
        location: 'Dhanmondi, Dhaka',
        status: 'sold',
        isFeatured: false,
        views: 188,
        daysAgo: 15,
      },
    ];

    const insertedListings: Array<{ _id: ObjectId; title: string; price: number; status: ListingStatus }> = [];
    for (const item of listingSpecs) {
      const createdDate = new Date(now - item.daysAgo * 24 * 60 * 60 * 1000);
      const doc = {
        title: item.title,
        description: item.description,
        images: item.images,
        price: item.price,
        categoryId: categoryIds[item.categoryName],
        condition: item.condition,
        location: item.location,
        sellerId,
        status: item.status,
        isFeatured: item.isFeatured,
        views: item.views,
        createdAt: createdDate,
        updatedAt: createdDate,
      };
      const res = await listings.insertOne(doc);
      insertedListings.push({
        _id: res.insertedId,
        title: item.title,
        price: item.price,
        status: item.status,
      });
    }

    // Seed one completed order + paid payment + verified review for testimonials & analytics
    const soldListing = insertedListings.find((l) => l.status === 'sold');
    if (soldListing) {
      const orderDate = new Date(now - 10 * 24 * 60 * 60 * 1000);
      const orderRes = await orders.insertOne({
        buyerId,
        sellerId,
        listingId: soldListing._id,
        amount: soldListing.price,
        status: 'delivered',
        paymentStatus: 'paid',
        shippingAddress: {
          fullName: 'Arafat Hossain',
          phone: '01711000004',
          street: 'House 18, Road 7, Sector 4, Uttara',
          city: 'Dhaka',
          postalCode: '1230',
        },
        createdAt: orderDate,
        updatedAt: orderDate,
      });

      await payments.insertOne({
        orderId: orderRes.insertedId,
        transactionId: 'BDW-SEED-DEMO-0001',
        amount: soldListing.price,
        method: 'sslcommerz',
        status: 'paid',
        gatewayResponse: { status: 'VALID', seeded: true },
        createdAt: orderDate,
      });

      await reviews.insertOne({
        orderId: orderRes.insertedId,
        reviewerId: buyerId,
        sellerId,
        listingId: soldListing._id,
        rating: 5,
        comment:
          'Smooth transaction and honest seller! The Kindle arrived exactly as described with the cover included.',
        createdAt: new Date(now - 8 * 24 * 60 * 60 * 1000),
      });
    }
  }

  // Seed one pending seller application for admin review demo
  const existingApp = await sellerApplications.findOne({ userId: pendingSellerId });
  if (!existingApp) {
    await sellerApplications.insertOne({
      userId: pendingSellerId,
      businessName: 'PortCity Vintage',
      businessDescription: 'Curated second-hand books, decor, and fashion pieces in Chattogram.',
      nidOrDocument: 'NID-1996452189045',
      status: 'pending',
      createdAt: new Date(),
    });
  }

  console.log('Seed completed successfully!');
  console.log('--- Demo Credentials ---');
  console.log(`Admin  : admin@bechedaw.com / Admin123 (id: ${adminId})`);
  console.log(`Seller : seller@bechedaw.com / Seller123 (approved)`);
  console.log(`Pending: pending.seller@bechedaw.com / Seller123 (pending)`);
  console.log(`Buyer  : buyer@bechedaw.com / Buyer123`);
}

seedDatabase()
  .catch((error) => {
    console.error('[Seed Failed]:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoClient.close();
  });
