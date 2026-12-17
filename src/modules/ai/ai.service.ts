import { GoogleGenAI } from '@google/genai';
import { getCollections } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/appError.js';
import { escapeRegex } from '../../utils/regex.js';
import type { AiChatInput } from './ai.validation.js';

interface SafeCatalogListing {
  id: string;
  title: string;
  price: number;
  condition: string;
  location: string;
  category: string;
  description: string;
  image: string;
  isFeatured: boolean;
}

const STOP_WORDS = new Set([
  'i',
  'need',
  'want',
  'looking',
  'for',
  'a',
  'an',
  'the',
  'in',
  'at',
  'under',
  'below',
  'above',
  'bdt',
  'tk',
  'taka',
  'price',
  'please',
  'find',
  'me',
  'show',
  'buy',
  'sell',
  'with',
  'and',
  'or',
  'is',
  'are',
  'do',
  'you',
  'have',
  'any',
]);

function extractKeywords(message: string): string[] {
  return message
    .toLowerCase()
    .replace(/[,৳!?."']/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 2 && !STOP_WORDS.has(word) && !/^\d+$/.test(word))
    .slice(0, 6);
}

async function fetchSafeCatalogForPrompt(message: string) {
  const { categories, listings } = getCollections();

  const activeCategories = await categories
    .find({ isActive: true }, { projection: { _id: 1, name: 1, description: 1 } })
    .sort({ name: 1 })
    .toArray();

  const keywords = extractKeywords(message);
  const baseFilter: Record<string, unknown> = {
    status: { $in: ['approved', 'active'] },
    isDeleted: { $ne: true },
  };

  let prioritizedRows: Record<string, unknown>[] = [];
  if (keywords.length > 0) {
    const keywordOr = keywords.flatMap((kw) => {
      const regex = { $regex: escapeRegex(kw), $options: 'i' };
      return [{ title: regex }, { description: regex }, { location: regex }];
    });

    prioritizedRows = await listings
      .aggregate([
        { $match: { ...baseFilter, $or: keywordOr } },
        { $sort: { isFeatured: -1, views: -1, createdAt: -1 } },
        { $limit: 20 },
        {
          $lookup: {
            from: 'categories',
            localField: 'categoryId',
            foreignField: '_id',
            as: 'categoryDoc',
          },
        },
        { $unwind: { path: '$categoryDoc', preserveNullAndEmptyArrays: true } },
      ])
      .toArray();
  }

  const prioritizedIds = prioritizedRows.map((doc) => doc._id);
  const fallbackRows = await listings
    .aggregate([
      {
        $match: {
          ...baseFilter,
          ...(prioritizedIds.length > 0 ? { _id: { $nin: prioritizedIds } } : {}),
        },
      },
      { $sort: { isFeatured: -1, createdAt: -1 } },
      { $limit: Math.max(10, 30 - prioritizedRows.length) },
      {
        $lookup: {
          from: 'categories',
          localField: 'categoryId',
          foreignField: '_id',
          as: 'categoryDoc',
        },
      },
      { $unwind: { path: '$categoryDoc', preserveNullAndEmptyArrays: true } },
    ])
    .toArray();

  const combined = [...prioritizedRows, ...fallbackRows];

  const catalog: SafeCatalogListing[] = combined.map((item) => ({
    id: String(item._id),
    title: String(item.title || ''),
    price: Number(item.price || 0),
    condition: String(item.condition || 'used'),
    location: String(item.location || ''),
    category: String((item.categoryDoc as { name?: string } | undefined)?.name || 'General'),
    description: String(item.description || '').slice(0, 180),
    image: Array.isArray(item.images) && item.images[0] ? String(item.images[0]) : '',
    isFeatured: Boolean(item.isFeatured),
  }));

  return {
    categories: activeCategories.map((c) => ({
      id: String(c._id),
      name: c.name,
      description: c.description,
    })),
    catalog,
  };
}

export async function askShoppingAssistant(input: AiChatInput) {
  if (!env.geminiApiKey) {
    throw new AppError(
      503,
      'Bechedaw Assistant is currently offline because GEMINI_API_KEY is not configured on the server.',
    );
  }

  const { categories, catalog } = await fetchSafeCatalogForPrompt(input.message);

  const systemInstruction = `You are "Bechedaw Assistant", the official AI shopping assistant for Bechedaw.com, a trusted community buy-and-sell marketplace for pre-owned goods in Bangladesh.

STRICT GROUNDING RULES:
1. You must ONLY recommend products that exist in the AVAILABLE_LISTINGS JSON provided in this prompt.
2. NEVER invent, guess, or fabricate listings, prices, locations, sellers, or stock availability.
3. If no exact match exists for the user's request (for example, budget, product type, or city), honestly state that no exact match is currently available, and optionally mention the closest real alternatives from AVAILABLE_LISTINGS if relevant.
4. When recommending a real listing, format its link as [Listing Title](/listings/LISTING_ID) and mention its exact price in BDT, condition, and location.
5. You may also suggest relevant categories from AVAILABLE_CATEGORIES and answer questions about:
   - Listing conditions: new, like-new, used, refurbished.
   - Buying & Payments: Buyers click Buy Now, enter shipping address, and pay securely via SSLCommerz. Funds are verified server-side. Once shipped by the seller and received, the buyer marks the order as Delivered and can leave a 1-5 star review.
   - Selling & Verification: Register with "I want to Sell" or apply via "Become a Seller". Admin reviews and approves sellers before they can create listings. Every new listing goes through admin moderation before appearing publicly.
6. Keep responses concise, friendly, structured, and helpful.`;

  const promptPayload = `AVAILABLE_CATEGORIES:
${JSON.stringify(categories)}

AVAILABLE_LISTINGS:
${JSON.stringify(
  catalog.map(({ image: _img, ...rest }) => rest),
)}

USER_MESSAGE:
${input.message}`;

  const GEMINI_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
  ] as const;

  const client = new GoogleGenAI({ apiKey: env.geminiApiKey });
  let lastError: Error | null = null;

  for (const model of GEMINI_MODELS) {
    try {
      const interaction = await client.interactions.create({
        model,
        system_instruction: systemInstruction,
        input: promptPayload,
        ...(input.previousInteractionId
          ? { previous_interaction_id: input.previousInteractionId }
          : {}),
      });

      const reply =
        interaction.output_text?.trim() ||
        'I could not generate a response right now. Please try rephrasing your question.';

      const recommendedListings = catalog
        .filter((item) => reply.includes(item.id))
        .slice(0, 4);

      return {
        reply,
        interactionId: interaction.id,
        recommendedListings,
      };
    } catch (error) {
      lastError = error as Error;
      console.warn(`[Gemini AI Fallback] Model ${model} failed:`, lastError.message);
    }
  }

  console.error('[Gemini AI Error]: All models failed:', lastError?.message);
  throw new AppError(
    502,
    'Bechedaw Assistant is temporarily unable to process your request. Please try again shortly.',
  );
}
