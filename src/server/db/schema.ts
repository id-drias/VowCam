import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/* ------------------------------------------------------------------ */
/* Hosts. Table shapes follow Better Auth's core schema.               */
/* ------------------------------------------------------------------ */

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: instant('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: instant('created_at').notNull().defaultNow(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (table) => [index('sessions_user_idx').on(table.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: instant('access_token_expires_at'),
    refreshTokenExpiresAt: instant('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: instant('created_at').notNull().defaultNow(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (table) => [index('accounts_user_idx').on(table.userId)],
);

export const verifications = pgTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: instant('expires_at').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (table) => [index('verifications_identifier_idx').on(table.identifier)],
);

/* ------------------------------------------------------------------ */
/* Events                                                               */
/* ------------------------------------------------------------------ */

export const eventMode = pgEnum('event_mode', ['disposable', 'hybrid']);
export const eventTier = pgEnum('event_tier', ['free', 'standard', 'pro']);
export const filmLook = pgEnum('film_look', ['golden', 'party', 'mono', 'clean']);

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hostId: text('host_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    /** Carried inside the QR code so a guessed link cannot open the gallery. */
    joinCode: text('join_code').notNull(),
    requireJoinCode: boolean('require_join_code').notNull().default(true),

    title: text('title').notNull(),
    eventDate: date('event_date', { mode: 'string' }).notNull(),
    timezone: text('timezone').notNull().default('UTC'),
    welcomeMessage: text('welcome_message'),
    accentColor: text('accent_color').notNull().default('#e4572e'),
    coverKey: text('cover_key'),

    mode: eventMode('mode').notNull().default('disposable'),
    filmLook: filmLook('film_look').notNull().default('golden'),
    dateStamp: boolean('date_stamp').notNull().default(true),
    keepOriginals: boolean('keep_originals').notNull().default(false),
    /** null means unlimited. */
    shotLimitPerGuest: integer('shot_limit_per_guest').default(25),
    /** null means photos are visible straight away. */
    revealAt: instant('reveal_at'),
    requireModeration: boolean('require_moderation').notNull().default(false),
    prompts: jsonb('prompts').$type<string[]>().notNull().default([]),

    tier: eventTier('tier').notNull().default('free'),
    stripePaymentId: text('stripe_payment_id'),
    isActive: boolean('is_active').notNull().default(true),
    /** When the host last closed the camera. Shots taken before this still count when a phone reconnects. */
    closedAt: instant('closed_at'),

    /** Running totals, changed in the same statement that enforces the plan limits. */
    guestCount: integer('guest_count').notNull().default(0),
    mediaCount: integer('media_count').notNull().default(0),

    createdAt: instant('created_at').notNull().defaultNow(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('events_slug_idx').on(table.slug),
    index('events_host_idx').on(table.hostId, table.createdAt),
    check('events_shot_limit_positive', sql`${table.shotLimitPerGuest} is null or ${table.shotLimitPerGuest} > 0`),
    check('events_counts_not_negative', sql`${table.guestCount} >= 0 and ${table.mediaCount} >= 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* Guests                                                               */
/* ------------------------------------------------------------------ */

export const guestSessions = pgTable(
  'guest_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    /** SHA-256 of the device token. The token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    displayName: text('display_name'),
    shotsUsed: integer('shots_used').notNull().default(0),
    isBlocked: boolean('is_blocked').notNull().default(false),
    createdAt: instant('created_at').notNull().defaultNow(),
    lastSeenAt: instant('last_seen_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('guest_sessions_token_idx').on(table.tokenHash),
    index('guest_sessions_event_idx').on(table.eventId, table.createdAt),
    check('guest_sessions_shots_not_negative', sql`${table.shotsUsed} >= 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* Media                                                                */
/* ------------------------------------------------------------------ */

export const mediaType = pgEnum('media_type', ['PHOTO', 'VIDEO', 'AUDIO']);
export const mediaStatus = pgEnum('media_status', ['pending', 'ready']);
export const mediaSource = pgEnum('media_source', ['camera', 'upload']);

export const mediaItems = pgTable(
  'media_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    guestSessionId: uuid('guest_session_id')
      .notNull()
      .references(() => guestSessions.id, { onDelete: 'cascade' }),
    /** Generated on the phone. Retrying the same shot reuses the same row. */
    clientId: uuid('client_id').notNull(),

    type: mediaType('type').notNull(),
    status: mediaStatus('status').notNull().default('pending'),
    source: mediaSource('source').notNull(),

    storageKey: text('storage_key').notNull(),
    thumbnailKey: text('thumbnail_key'),
    /** The unfiltered frame, kept when the host asks for clean originals. */
    cleanKey: text('clean_key'),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    width: integer('width'),
    height: integer('height'),
    durationMs: integer('duration_ms'),
    caption: text('caption'),

    isApproved: boolean('is_approved').notNull().default(true),
    isHidden: boolean('is_hidden').notNull().default(false),
    isFeatured: boolean('is_featured').notNull().default(false),

    capturedAt: instant('captured_at').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
    readyAt: instant('ready_at'),
  },
  (table) => [
    uniqueIndex('media_items_client_idx').on(table.guestSessionId, table.clientId),
    index('media_items_gallery_idx').on(table.eventId, table.status, table.capturedAt, table.id),
    index('media_items_live_idx').on(table.eventId, table.readyAt),
  ],
);

export interface ExportedFile {
  key: string;
  name: string;
  /** Was hidden or gone when the part was handed out again. If it returns, it goes in a new part. */
  leftOut?: true;
}

/**
 * Which files went into each ZIP of an album too big for one. Parts that were
 * handed out never change, so nothing can slip from one into another.
 */
export const exportParts = pgTable(
  'export_parts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    /** Counts from 1. */
    number: integer('number').notNull(),
    files: jsonb('files').$type<ExportedFile[]>().notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('export_parts_number_idx').on(table.eventId, table.number)],
);

/* ------------------------------------------------------------------ */
/* Payments                                                             */
/* ------------------------------------------------------------------ */

export const paymentStatus = pgEnum('payment_status', ['pending', 'paid', 'refunded', 'expired']);
export const paymentProvider = pgEnum('payment_provider', ['stripe', 'test']);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Orders are kept for the books when the event or the host is gone. The title and email say what they were for. */
    eventId: uuid('event_id').references(() => events.id, { onDelete: 'set null' }),
    hostId: text('host_id').references(() => users.id, { onDelete: 'set null' }),
    eventTitle: text('event_title'),
    buyerEmail: text('buyer_email'),
    provider: paymentProvider('provider').notNull(),
    /** The pass this order starts from, and the one it leads to. */
    fromTier: eventTier('from_tier').notNull().default('free'),
    tier: eventTier('tier').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull(),
    status: paymentStatus('status').notNull().default('pending'),
    /** Stripe Checkout Session id. */
    checkoutId: text('checkout_id'),
    /** Stripe PaymentIntent id. */
    paymentId: text('payment_id'),
    createdAt: instant('created_at').notNull().defaultNow(),
    paidAt: instant('paid_at'),
    refundedAt: instant('refunded_at'),
    /** The latest dispute the owner was told about: Stripe's id and status for it. */
    disputeId: text('dispute_id'),
    disputeStatus: text('dispute_status'),
  },
  (table) => [
    uniqueIndex('payments_checkout_idx').on(table.checkoutId),
    index('payments_event_idx').on(table.eventId, table.createdAt),
    index('payments_payment_idx').on(table.paymentId),
  ],
);

/* ------------------------------------------------------------------ */
/* Rate limits (fixed windows, shared by every server instance)         */
/* ------------------------------------------------------------------ */

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  hits: integer('hits').notNull(),
  resetAt: instant('reset_at').notNull(),
});

/* ------------------------------------------------------------------ */
/* Relations and row types                                              */
/* ------------------------------------------------------------------ */

export const eventRelations = relations(events, ({ one, many }) => ({
  host: one(users, { fields: [events.hostId], references: [users.id] }),
  guests: many(guestSessions),
  media: many(mediaItems),
  payments: many(payments),
}));

export const guestSessionRelations = relations(guestSessions, ({ one, many }) => ({
  event: one(events, { fields: [guestSessions.eventId], references: [events.id] }),
  media: many(mediaItems),
}));

export const mediaItemRelations = relations(mediaItems, ({ one }) => ({
  event: one(events, { fields: [mediaItems.eventId], references: [events.id] }),
  guest: one(guestSessions, { fields: [mediaItems.guestSessionId], references: [guestSessions.id] }),
}));

export const paymentRelations = relations(payments, ({ one }) => ({
  event: one(events, { fields: [payments.eventId], references: [events.id] }),
}));

export type UserRow = typeof users.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;
export type GuestSessionRow = typeof guestSessions.$inferSelect;
export type MediaItemRow = typeof mediaItems.$inferSelect;
export type ExportPartRow = typeof exportParts.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
