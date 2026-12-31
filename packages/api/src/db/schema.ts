import type { EmailErrorKind, EmailKind } from '@betel/shared'
import { pgTable, text, uuid, integer, smallint, timestamp, jsonb, boolean, index, primaryKey, unique, doublePrecision, type AnyPgColumn } from 'drizzle-orm/pg-core'
import type { MediaVariant } from '@betel/shared'

export const sites = pgTable('sites', {
  slug:      text('slug').primaryKey(),
  name:      text('name').notNull(),
  accent:    text('accent').notNull(),
  address:   text('address'),
  // Structured address (0013_site_address_fields) for the site's schema.org Church markup
  streetAddress:   text('street_address'),
  postalCode:      text('postal_code'),
  addressLocality: text('address_locality'),
  addressRegion:   text('address_region'),
  addressCountry:  text('address_country'),
  latitude:        doublePrecision('latitude'),
  longitude:       doublePrecision('longitude'),
  telephone:       text('telephone'),
  email:           text('email'),
  /** The photo behind the hero of the site's page (spec 17); not exposed, see services/sites.ts. */
  headerImageId:   uuid('header_image_id').references((): AnyPgColumn => media.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

export const groups = pgTable('groups', {
  id:            uuid('id').primaryKey().defaultRandom(),
  title:         text('title').notNull(),
  sites:         text('sites').array().notNull().default([]),
  orderPosition: integer('order_position').notNull().default(0),
  state:         text('state').notNull().default('draft'),
  /** Phone section preview (card deck) for long groups; off = always the plain list. */
  sectionPreview: boolean('section_preview').notNull().default(true),
  createdAt:     timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

export const users = pgTable('users', {
  id:                 uuid('id').primaryKey().defaultRandom(),
  email:              text('email').notNull().unique(),
  passwordHash:       text('password_hash').notNull(),
  role:               text('role').notNull().default('admin'),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  /** Invited by email and no password chosen yet (0020_account_emails). */
  invitePending:      boolean('invite_pending').notNull().default(false),
  createdAt:          timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt:          timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

/** Admin login sessions behind the refresh-token cookie (ADR-031). Only token hashes are stored. */
export const adminSessions = pgTable('admin_sessions', {
  id:                uuid('id').primaryKey().defaultRandom(),
  userId:            uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash:         text('token_hash').notNull().unique(),
  previousTokenHash: text('previous_token_hash'),
  rotatedAt:         timestamp('rotated_at', { withTimezone: true }),
  userAgent:         text('user_agent'),
  createdAt:         timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  lastUsedAt:        timestamp('last_used_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt:         timestamp('expires_at', { withTimezone: true }).notNull(),
}, t => [
  index('admin_sessions_user_id_idx').on(t.userId),
  index('admin_sessions_previous_token_hash_idx').on(t.previousTokenHash),
])

/** Refresh tokens replaced by a rotation, kept for reuse detection until the session ends (ADR-031). */
export const adminSessionUsedTokens = pgTable('admin_session_used_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  sessionId: uuid('session_id').notNull().references(() => adminSessions.id, { onDelete: 'cascade' }),
  usedAt:    timestamp('used_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  index('admin_session_used_tokens_session_id_idx').on(t.sessionId),
])

export const auditLog = pgTable('audit_log', {
  id:         uuid('id').primaryKey().defaultRandom(),
  userId:     uuid('user_id'),
  userEmail:  text('user_email').notNull().default(''),
  action:     text('action').notNull(),
  entityType: text('entity_type').notNull().default('content'),
  entityId:   uuid('entity_id'),
  detail:     jsonb('detail').notNull().default({}),
  createdAt:  timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  index('audit_log_entity_idx').on(t.entityType, t.entityId),
  index('audit_log_created_idx').on(t.createdAt),
])

export const media = pgTable('media', {
  id:           uuid('id').primaryKey().defaultRandom(),
  url:          text('url').notNull().unique(),
  filename:     text('filename').notNull(),
  originalName: text('original_name').notNull().default(''),
  size:         integer('size').notNull().default(0),
  mimeType:     text('mime_type').notNull().default(''),
  /** Generated sizes, ascending, including the file above; null for ordinary uploads (ADR-038). */
  variants:     jsonb('variants').$type<MediaVariant[]>(),
  createdAt:    timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

export const analyticsEvents = pgTable('analytics_events', {
  id:          uuid('id').primaryKey().defaultRandom(),
  eventType:   text('event_type').notNull(),
  siteSlug:    text('site_slug'),
  itemId:      uuid('item_id'),
  url:         text('url'),
  shortLinkId: uuid('short_link_id').references(() => shortLinks.id, { onDelete: 'set null' }),
  occurredAt:  timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  index('analytics_events_type_occurred_idx').on(t.eventType, t.occurredAt),
  index('analytics_events_site_occurred_idx').on(t.siteSlug, t.occurredAt),
])

export const contentItems = pgTable('content_items', {
  id:            uuid('id').primaryKey().defaultRandom(),
  type:          text('type').notNull(),
  state:         text('state').notNull().default('draft'),
  sites:         text('sites').array().notNull().default([]),
  exclusiveSite: text('exclusive_site').references(() => sites.slug),
  orderPosition: integer('order_position').notNull().default(0),
  groupId:       uuid('group_id').references(() => groups.id),
  // Leads the group's collapsed preview on phones; cleared whenever group_id changes (BR-057).
  pinnedInGroup: boolean('pinned_in_group').notNull().default(false),
  expiresAt:     timestamp('expires_at', { withTimezone: true }),
  data:          jsonb('data').notNull().default({}),
  createdAt:     timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

export const languages = pgTable('languages', {
  code:      text('code').primaryKey(),
  name:      text('name').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  enabled:   boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

export const uiTranslations = pgTable('ui_translations', {
  locale:    text('locale').notNull().references(() => languages.code, { onDelete: 'cascade' }),
  key:       text('key').notNull(),
  value:     text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.locale, t.key] }),
])

export const contentTranslations = pgTable('content_translations', {
  id:            uuid('id').primaryKey().defaultRandom(),
  contentItemId: uuid('content_item_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
  locale:        text('locale').notNull().references(() => languages.code, { onDelete: 'cascade' }),
  data:          jsonb('data').notNull().default({}),
  createdAt:     timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  unique().on(t.contentItemId, t.locale),
  index('content_translations_item_idx').on(t.contentItemId),
])

export const errorLogs = pgTable('error_logs', {
  id:         uuid('id').primaryKey().defaultRandom(),
  message:    text('message').notNull(),
  stack:      text('stack'),
  url:        text('url'),
  siteSlug:   text('site_slug'),
  device:     jsonb('device').notNull().default({}),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  index('error_logs_occurred_idx').on(t.occurredAt),
  index('error_logs_site_occurred_idx').on(t.siteSlug, t.occurredAt),
])

export const shortLinks = pgTable('short_links', {
  id:            uuid('id').primaryKey().defaultRandom(),
  code:          text('code').notNull().unique(),
  label:         text('label').notNull(),
  contentItemId: uuid('content_item_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
  siteSlug:      text('site_slug').references(() => sites.slug, { onDelete: 'set null' }),
  createdAt:     timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  createdBy:     uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  previewMode:   text('preview_mode').$type<'content' | 'destination'>().notNull().default('content'),
}, t => [
  index('short_links_content_item_idx').on(t.contentItemId),
])

export const groupTranslations = pgTable('group_translations', {
  id:        uuid('id').primaryKey().defaultRandom(),
  groupId:   uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  locale:    text('locale').notNull().references(() => languages.code, { onDelete: 'cascade' }),
  title:     text('title').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  unique().on(t.groupId, t.locale),
])

// Series (spec 10, 0017_series): site-independent ministry labels; N:M with content items (max 2 per item).
export const series = pgTable('series', {
  id:               uuid('id').primaryKey().defaultRandom(),
  slug:             text('slug').notNull().unique(),
  name:             text('name').notNull(),
  description:      text('description').notNull().default(''),
  coverImage:       text('cover_image'),
  /** Read from the uploaded file (services/cover-image.ts); null for an external URL. */
  coverWidth:       integer('cover_width'),
  coverHeight:      integer('cover_height'),
  coverTransparent: boolean('cover_transparent').notNull().default(false),
  /** Page theme (BR-070): all four are set, or none. */
  themeLightBackground: text('theme_light_background'),
  themeLightText:       text('theme_light_text'),
  themeDarkBackground:  text('theme_dark_background'),
  themeDarkText:        text('theme_dark_text'),
  link:             text('link'),
  ctaText:          text('cta_text'),
  state:            text('state').$type<'draft' | 'published'>().notNull().default('draft'),
  /** Set on the first publish; the slug is locked once set (BR-068). */
  firstPublishedAt: timestamp('first_published_at', { withTimezone: true }),
  createdAt:        timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt:        timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

export const contentSeries = pgTable('content_series', {
  contentItemId: uuid('content_item_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
  seriesId:      uuid('series_id').notNull().references(() => series.id, { onDelete: 'cascade' }),
}, t => [
  primaryKey({ columns: [t.contentItemId, t.seriesId] }),
  index('content_series_series_idx').on(t.seriesId),
])

// Items shown on a series page without belonging to it (spec 15, BR-071 / BR-072).
export const seriesFeaturedItems = pgTable('series_featured_items', {
  seriesId:      uuid('series_id').notNull().references(() => series.id, { onDelete: 'cascade' }),
  contentItemId: uuid('content_item_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
}, t => [
  primaryKey({ columns: [t.seriesId, t.contentItemId] }),
  index('series_featured_items_item_idx').on(t.contentItemId),
])

export const seriesTranslations = pgTable('series_translations', {
  id:          uuid('id').primaryKey().defaultRandom(),
  seriesId:    uuid('series_id').notNull().references(() => series.id, { onDelete: 'cascade' }),
  locale:      text('locale').notNull().references(() => languages.code, { onDelete: 'cascade' }),
  name:        text('name'),
  description: text('description'),
  ctaText:     text('cta_text'),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  unique().on(t.seriesId, t.locale),
])

// Account emails (spec 16, 0020_account_emails). `email_settings` holds at most one row.
export const emailSettings = pgTable('email_settings', {
  id:           smallint('id').primaryKey().default(1),
  provider:     text('provider').notNull().default('brevo'),
  apiKeyCipher: text('api_key_cipher'),
  /** Last 4 characters of the key. */
  apiKeyHint:   text('api_key_hint'),
  fromName:     text('from_name').notNull().default(''),
  fromEmail:    text('from_email').notNull().default(''),
  replyTo:      text('reply_to'),
  enabled:      boolean('enabled').notNull().default(false),
  /** Last successful test; cleared when the key or the sender changes. */
  testedAt:     timestamp('tested_at', { withTimezone: true }),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

export const accountTokens = pgTable('account_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  purpose:   text('purpose').$type<'reset' | 'invite'>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, t => [
  index('account_tokens_user_id_idx').on(t.userId),
])

export const emailLog = pgTable('email_log', {
  id:         uuid('id').primaryKey().defaultRandom(),
  kind:       text('kind').$type<EmailKind>().notNull(),
  userId:     uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  recipient:  text('recipient').notNull(),
  status:     text('status').$type<'sent' | 'failed'>().notNull(),
  errorKind:  text('error_kind').$type<EmailErrorKind>(),
  detail:     text('detail'),
  providerId: text('provider_id'),
  createdAt:  timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  index('email_log_created_idx').on(t.createdAt),
])
