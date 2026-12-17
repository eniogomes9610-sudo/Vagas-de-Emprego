import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  avatarUrl: text('avatar_url'),
  role: text('role').notNull().default('client'), // 'client' | 'professional' | 'admin'
  province: text('province').default('Luanda'),
  municipality: text('municipality').default('Luanda'),
  isBlocked: boolean('is_blocked').notNull().default(false),
  blockReason: text('block_reason'),
  fraudStrikes: integer('fraud_strikes').notNull().default(0),
  registrationCompleted: boolean('registration_completed').notNull().default(false),
  accessPlanTier: text('access_plan_tier'), // 'access_client' | 'access_pro' | 'access_enterprise' | 'admin_owner'
  accessPlanStatus: text('access_plan_status').notNull().default('pending_payment'), // 'pending_payment' | 'active' | 'expired'
  accessPlanPaidAt: timestamp('access_plan_paid_at'),
  accessPlanExpiresAt: timestamp('access_plan_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serviceCategories = pgTable('service_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  iconName: text('icon_name').notNull(),
  defaultLeadFeeKz: integer('default_lead_fee_kz').notNull().default(1500),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const professionals = pgTable('professionals', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  businessName: text('business_name').notNull(),
  headline: text('headline').notNull(),
  bio: text('bio').notNull(),
  primaryCategoryId: integer('primary_category_id')
    .references(() => serviceCategories.id)
    .notNull(),
  country: text('country').notNull().default('Angola'),
  province: text('province').notNull(),
  municipality: text('municipality').notNull(),
  address: text('address'),
  servesDiaspora: boolean('serves_diaspora').notNull().default(true),
  yearsExperience: integer('years_experience').notNull().default(1),
  verificationStatus: text('verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
  verifiedAt: timestamp('verified_at'),
  planTier: text('plan_tier').notNull().default('free'), // 'free' | 'pro' | 'enterprise'
  isFeatured: boolean('is_featured').notNull().default(false),
  featuredUntil: timestamp('featured_until'),
  leadCredits: integer('lead_credits').notNull().default(5),
  commissionRateBps: integer('commission_rate_bps').notNull().default(1000), // 1000 = 10%
  ratingAvg: doublePrecision('rating_avg').notNull().default(0),
  ratingCount: integer('rating_count').notNull().default(0),
  completedContracts: integer('completed_contracts').notNull().default(0),
  coverImageUrl: text('cover_image_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  professionalId: integer('professional_id')
    .references(() => professionals.id)
    .notNull(),
  categoryId: integer('category_id')
    .references(() => serviceCategories.id)
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  pricingType: text('pricing_type').notNull().default('fixed'), // 'fixed' | 'hourly' | 'quote'
  basePriceKz: integer('base_price_kz').notNull(),
  estimatedDuration: text('estimated_duration'),
  province: text('province').notNull(),
  municipality: text('municipality').notNull(),
  imageUrl: text('image_url'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const portfolioItems = pgTable('portfolio_items', {
  id: serial('id').primaryKey(),
  professionalId: integer('professional_id')
    .references(() => professionals.id)
    .notNull(),
  title: text('title').notNull(),
  description: text('description'),
  imageUrl: text('image_url').notNull(),
  categoryLabel: text('category_label'),
  completedYear: integer('completed_year'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serviceRequests = pgTable('service_requests', {
  id: serial('id').primaryKey(),
  requestCode: text('request_code').notNull().unique(),
  clientId: integer('client_id')
    .references(() => users.id)
    .notNull(),
  targetProfessionalId: integer('target_professional_id').references(
    () => professionals.id,
  ),
  categoryId: integer('category_id')
    .references(() => serviceCategories.id)
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  country: text('country').notNull().default('Angola'),
  province: text('province').notNull(),
  municipality: text('municipality').notNull(),
  addressDetails: text('address_details'),
  isDiasporaOrder: boolean('is_diaspora_order').notNull().default(false),
  preferredCurrency: text('preferred_currency').notNull().default('AOA'),
  budgetMinKz: integer('budget_min_kz'),
  budgetMaxKz: integer('budget_max_kz'),
  preferredDate: text('preferred_date'),
  urgency: text('urgency').notNull().default('normal'), // 'normal' | 'urgent' | 'flexible'
  status: text('status').notNull().default('open'), // 'open' | 'proposals_received' | 'contracted' | 'cancelled'
  leadFeeKz: integer('lead_fee_kz').notNull().default(1500),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const proposals = pgTable('proposals', {
  id: serial('id').primaryKey(),
  proposalCode: text('proposal_code').notNull().unique(),
  requestId: integer('request_id')
    .references(() => serviceRequests.id)
    .notNull(),
  professionalId: integer('professional_id')
    .references(() => professionals.id)
    .notNull(),
  proposedPriceKz: integer('proposed_price_kz').notNull(),
  estimatedDays: integer('estimated_days').notNull(),
  scopeMessage: text('scope_message').notNull(),
  validUntil: text('valid_until'),
  leadFeePaidKz: integer('lead_fee_paid_kz').notNull().default(0),
  status: text('status').notNull().default('submitted'), // 'submitted' | 'accepted' | 'rejected' | 'withdrawn'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contracts = pgTable('contracts', {
  id: serial('id').primaryKey(),
  contractCode: text('contract_code').notNull().unique(),
  requestId: integer('request_id')
    .references(() => serviceRequests.id)
    .notNull(),
  proposalId: integer('proposal_id')
    .references(() => proposals.id)
    .notNull()
    .unique(),
  clientId: integer('client_id')
    .references(() => users.id)
    .notNull(),
  professionalId: integer('professional_id')
    .references(() => professionals.id)
    .notNull(),
  agreedPriceKz: integer('agreed_price_kz').notNull(),
  commissionRateBps: integer('commission_rate_bps').notNull().default(1000),
  platformCommissionKz: integer('platform_commission_kz').notNull(),
  professionalNetKz: integer('professional_net_kz').notNull(),
  status: text('status').notNull().default('pending_payment'), // 'pending_payment' | 'funded_in_escrow' | 'in_progress' | 'delivered' | 'completed' | 'disputed' | 'cancelled'
  payoutStatus: text('payout_status').notNull().default('unfunded'), // 'unfunded' | 'locked_in_escrow' | 'released_to_pro' | 'frozen_dispute' | 'refunded_client'
  completionPin: text('completion_pin'),
  receiptHash: text('receipt_hash'),
  escrowLockedAt: timestamp('escrow_locked_at'),
  startedAt: timestamp('started_at'),
  deliveredAt: timestamp('delivered_at'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  transactionRef: text('transaction_ref').notNull().unique(),
  contractId: integer('contract_id').references(() => contracts.id),
  payerUserId: integer('payer_user_id')
    .references(() => users.id)
    .notNull(),
  payeeProfessionalId: integer('payee_professional_id').references(
    () => professionals.id,
  ),
  paymentType: text('payment_type').notNull(), // 'contract_escrow' | 'professional_payout' | 'plan_subscription' | 'profile_boost' | 'qualified_lead_fee' | 'sponsored_ad'
  provider: text('provider').notNull().default('multicaixa_express'), // 'multicaixa_express' | 'bank_reference' | 'card_gateway' | 'sepa_mbway_eur' | 'pix_brl' | 'wire_usd' | 'wise_paypal_intl'
  currency: text('currency').notNull().default('AOA'), // 'AOA' | 'USD' | 'EUR' | 'BRL'
  originalAmount: doublePrecision('original_amount').notNull().default(0),
  exchangeRateToKz: doublePrecision('exchange_rate_to_kz').notNull().default(1),
  grossAmountKz: integer('gross_amount_kz').notNull(),
  commissionAmountKz: integer('commission_amount_kz').notNull().default(0),
  netAmountKz: integer('net_amount_kz').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'authorized' | 'captured' | 'released' | 'refunded' | 'failed'
  providerPayload: text('provider_payload'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  contractId: integer('contract_id')
    .references(() => contracts.id)
    .notNull()
    .unique(),
  reviewerUserId: integer('reviewer_user_id')
    .references(() => users.id)
    .notNull(),
  professionalId: integer('professional_id')
    .references(() => professionals.id)
    .notNull(),
  rating: integer('rating').notNull(),
  punctualityRating: integer('punctuality_rating').notNull().default(5),
  qualityRating: integer('quality_rating').notNull().default(5),
  comment: text('comment').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const disputes = pgTable('disputes', {
  id: serial('id').primaryKey(),
  disputeCode: text('dispute_code').notNull().unique(),
  contractId: integer('contract_id')
    .references(() => contracts.id)
    .notNull(),
  openedByUserId: integer('opened_by_user_id')
    .references(() => users.id)
    .notNull(),
  reason: text('reason').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'under_review' | 'resolved_refund_client' | 'resolved_release_pro' | 'closed'
  adminResolutionNotes: text('admin_resolution_notes'),
  resolvedByUserId: integer('resolved_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  requestId: integer('request_id').references(() => serviceRequests.id),
  contractId: integer('contract_id').references(() => contracts.id),
  senderUserId: integer('sender_user_id')
    .references(() => users.id)
    .notNull(),
  recipientUserId: integer('recipient_user_id')
    .references(() => users.id)
    .notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sponsoredAds = pgTable('sponsored_ads', {
  id: serial('id').primaryKey(),
  professionalId: integer('professional_id').references(() => professionals.id),
  title: text('title').notNull(),
  tagline: text('tagline').notNull(),
  province: text('province').notNull(),
  categorySlug: text('category_slug'),
  dailyBudgetKz: integer('daily_budget_kz').notNull().default(5000),
  isActive: boolean('is_active').notNull().default(true),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const commissionNotifications = pgTable('commission_notifications', {
  id: serial('id').primaryKey(),
  recipientUserId: integer('recipient_user_id').references(() => users.id),
  paymentId: integer('payment_id').references(() => payments.id),
  contractCode: text('contract_code'),
  transactionRef: text('transaction_ref').notNull(),
  paymentType: text('payment_type').notNull(),
  currency: text('currency').notNull().default('AOA'),
  grossAmountKz: integer('gross_amount_kz').notNull(),
  commissionRateBps: integer('commission_rate_bps').notNull().default(1000),
  commissionAmountKz: integer('commission_amount_kz').notNull(),
  professionalNetKz: integer('professional_net_kz').notNull().default(0),
  keilaMessage: text('keila_message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const socialInviteCampaigns = pgTable('social_invite_campaigns', {
  id: serial('id').primaryKey(),
  creatorUserId: integer('creator_user_id')
    .references(() => users.id)
    .notNull(),
  inviteCode: text('invite_code').notNull().unique(),
  inviteUrl: text('invite_url').notNull(),
  targetAudience: text('target_audience').notNull().default('all'), // 'all' | 'clients' | 'professionals' | 'diaspora'
  autoShareEnabled: boolean('auto_share_enabled').notNull().default(true),
  cadence: text('cadence').notNull().default('daily'), // 'daily' | 'weekly' | 'on_new_service'
  networksPayloadJson: text('networks_payload_json').notNull().default('[]'),
  dispatchedNetworksCount: integer('dispatched_networks_count').notNull().default(0),
  clicksCount: integer('clicks_count').notNull().default(0),
  lastDispatchedAt: timestamp('last_dispatched_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employerOpportunities = pgTable('employer_opportunities', {
  id: serial('id').primaryKey(),
  opportunityCode: text('opportunity_code').notNull().unique(),
  companyName: text('company_name').notNull(),
  sector: text('sector').notNull(),
  roleOrServiceNeed: text('role_or_service_need').notNull(),
  categorySlug: text('category_slug').notNull().default('empresas'),
  region: text('region').notNull().default('angola'), // 'angola' | 'diaspora'
  locationLabel: text('location_label').notNull(),
  contractType: text('contract_type').notNull().default('contrato_fornecedor'), // 'emprego_tecnico' | 'contrato_fornecedor' | 'projeto_remoto' | 'bolsa_prestadores'
  workMode: text('work_mode').notNull().default('presencial'), // 'remoto' | 'hibrido' | 'presencial'
  salaryMinKz: integer('salary_min_kz'),
  salaryMaxKz: integer('salary_max_kz'),
  estimatedCompensation: text('estimated_compensation').notNull(),
  summary: text('summary').notNull(),
  sourceUrl: text('source_url'),
  sourceTitle: text('source_title'),
  discoveryMode: text('discovery_mode').notNull().default('auto_publish_scan'), // 'auto_publish_scan' | 'manual_scan'
  isActive: boolean('is_active').notNull().default(true),
  discoveredAt: timestamp('discovered_at').defaultNow().notNull(),
});

export const employerApplications = pgTable('employer_applications', {
  id: serial('id').primaryKey(),
  opportunityId: integer('opportunity_id')
    .references(() => employerOpportunities.id)
    .notNull(),
  applicantUserId: integer('applicant_user_id')
    .references(() => users.id)
    .notNull(),
  professionalId: integer('professional_id').references(() => professionals.id),
  pitchMessage: text('pitch_message').notNull(),
  status: text('status').notNull().default('submitted'), // 'submitted' | 'shortlisted' | 'contacted'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const candidateProfiles = pgTable('candidate_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  desiredRole: text('desired_role').notNull(),
  primaryCategoryId: integer('primary_category_id')
    .references(() => serviceCategories.id)
    .notNull(),
  professionalSummary: text('professional_summary').notNull(),
  yearsExperience: integer('years_experience').notNull().default(0),
  education: text('education').notNull(),
  workExperience: text('work_experience').notNull(),
  skills: text('skills').notNull(),
  languages: text('languages').notNull().default('Português'),
  availability: text('availability').notNull().default('imediata'), // 'imediata' | '15_dias' | '30_dias' | 'remoto'
  workRegionPreference: text('work_region_preference').notNull().default('both'), // 'angola' | 'diaspora' | 'both'
  country: text('country').notNull().default('Angola'),
  province: text('province').notNull(),
  municipality: text('municipality').notNull(),
  cvFileUrl: text('cv_file_url'),
  cvFileName: text('cv_file_name'),
  keilaDispatchEnabled: boolean('keila_dispatch_enabled').notNull().default(true),
  profileStatus: text('profile_status').notNull().default('ready_for_keila'), // 'ready_for_keila' | 'under_review' | 'paused'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cvDispatches = pgTable('cv_dispatches', {
  id: serial('id').primaryKey(),
  dispatchCode: text('dispatch_code').notNull().unique(),
  candidateProfileId: integer('candidate_profile_id')
    .references(() => candidateProfiles.id)
    .notNull(),
  candidateUserId: integer('candidate_user_id')
    .references(() => users.id)
    .notNull(),
  opportunityId: integer('opportunity_id')
    .references(() => employerOpportunities.id)
    .notNull(),
  matchScore: integer('match_score').notNull().default(75), // 0 - 100
  keilaMatchReason: text('keila_match_reason').notNull(),
  keilaCoverLetter: text('keila_cover_letter').notNull(),
  dispatchedChannel: text('dispatched_channel').notNull().default('IA Keila · Intermediação Oficial Vagas de emprego'),
  status: text('status').notNull().default('sent_by_keila'), // 'sent_by_keila' | 'viewed_by_employer' | 'interview_scheduled' | 'hired' | 'archived'
  dispatchedByAdminId: integer('dispatched_by_admin_id').references(() => users.id),
  dispatchedAt: timestamp('dispatched_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const candidateJobNotifications = pgTable('candidate_job_notifications', {
  id: serial('id').primaryKey(),
  notificationCode: text('notification_code').notNull().unique(),
  candidateProfileId: integer('candidate_profile_id')
    .references(() => candidateProfiles.id)
    .notNull(),
  candidateUserId: integer('candidate_user_id')
    .references(() => users.id)
    .notNull(),
  opportunityId: integer('opportunity_id')
    .references(() => employerOpportunities.id)
    .notNull(),
  matchScore: integer('match_score').notNull().default(70), // 0 - 100
  keilaTitle: text('keila_title').notNull(),
  keilaMessage: text('keila_message').notNull(),
  matchHighlights: text('match_highlights').notNull(),
  triggerSource: text('trigger_source').notNull().default('auto_keila_match'), // 'auto_keila_match' | 'new_vacancy_alert' | 'profile_update_match' | 'manual_refresh' | 'cv_dispatched'
  candidateStatus: text('candidate_status').notNull().default('suggested'), // 'suggested' | 'interested' | 'dismissed' | 'cv_sent'
  isRead: boolean('is_read').notNull().default(false),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const securityFraudEvents = pgTable('security_fraud_events', {
  id: serial('id').primaryKey(),
  eventCode: text('event_code').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  relatedUserId: integer('related_user_id').references(() => users.id),
  contractId: integer('contract_id').references(() => contracts.id),
  channel: text('channel').notNull(), // 'chat' | 'proposal' | 'request' | 'profile' | 'contract'
  eventType: text('event_type').notNull(), // 'contact_bypass_attempt' | 'off_platform_payment_attempt' | 'invalid_pin_release' | 'auto_block_threshold'
  severity: text('severity').notNull().default('medium'), // 'medium' | 'high' | 'critical'
  detectedPattern: text('detected_pattern').notNull(),
  excerptRedacted: text('excerpt_redacted').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'reviewed' | 'resolved'
  adminNotes: text('admin_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const userPaymentPreferences = pgTable('user_payment_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  preferredCurrency: text('preferred_currency').notNull().default('AOA'), // 'AOA' | 'USD' | 'EUR' | 'BRL'
  defaultProvider: text('default_provider').notNull().default('multicaixa_express'),
  payoutCurrency: text('payout_currency').notNull().default('AOA'), // 'AOA' | 'USD' | 'EUR' | 'BRL'
  acceptedCurrencies: text('accepted_currencies').notNull().default('AOA,USD,EUR,BRL'),
  autoConvertDisplay: boolean('auto_convert_display').notNull().default(true),
  taxRateBps: integer('tax_rate_bps').notNull().default(0), // 0 - 2500 (0% - 25%)
  urgencyFeeBps: integer('urgency_fee_bps').notNull().default(0), // 0 - 3000 (0% - 30%)
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userPaymentMethods = pgTable('user_payment_methods', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  currency: text('currency').notNull().default('AOA'), // 'AOA' | 'USD' | 'EUR' | 'BRL'
  provider: text('provider').notNull().default('multicaixa_express'),
  usageScope: text('usage_scope').notNull().default('both'), // 'payment' | 'payout' | 'both'
  label: text('label').notNull(),
  accountHolder: text('account_holder').notNull(),
  accountReference: text('account_reference').notNull(),
  bankOrNetwork: text('bank_or_network'),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  professional: one(professionals, {
    fields: [users.id],
    references: [professionals.userId],
  }),
  paymentPreferences: one(userPaymentPreferences, {
    fields: [users.id],
    references: [userPaymentPreferences.userId],
  }),
  paymentMethods: many(userPaymentMethods),
  requests: many(serviceRequests),
  clientContracts: many(contracts),
  reviewsGiven: many(reviews),
}));

export const professionalsRelations = relations(professionals, ({ one, many }) => ({
  user: one(users, {
    fields: [professionals.userId],
    references: [users.id],
  }),
  primaryCategory: one(serviceCategories, {
    fields: [professionals.primaryCategoryId],
    references: [serviceCategories.id],
  }),
  services: many(services),
  portfolio: many(portfolioItems),
  proposals: many(proposals),
  contracts: many(contracts),
  reviews: many(reviews),
}));

export const servicesRelations = relations(services, ({ one }) => ({
  professional: one(professionals, {
    fields: [services.professionalId],
    references: [professionals.id],
  }),
  category: one(serviceCategories, {
    fields: [services.categoryId],
    references: [serviceCategories.id],
  }),
}));

export const serviceRequestsRelations = relations(serviceRequests, ({ one, many }) => ({
  client: one(users, {
    fields: [serviceRequests.clientId],
    references: [users.id],
  }),
  category: one(serviceCategories, {
    fields: [serviceRequests.categoryId],
    references: [serviceCategories.id],
  }),
  targetProfessional: one(professionals, {
    fields: [serviceRequests.targetProfessionalId],
    references: [professionals.id],
  }),
  proposals: many(proposals),
  contracts: many(contracts),
}));

export const proposalsRelations = relations(proposals, ({ one }) => ({
  request: one(serviceRequests, {
    fields: [proposals.requestId],
    references: [serviceRequests.id],
  }),
  professional: one(professionals, {
    fields: [proposals.professionalId],
    references: [professionals.id],
  }),
}));

export const contractsRelations = relations(contracts, ({ one, many }) => ({
  request: one(serviceRequests, {
    fields: [contracts.requestId],
    references: [serviceRequests.id],
  }),
  proposal: one(proposals, {
    fields: [contracts.proposalId],
    references: [proposals.id],
  }),
  client: one(users, {
    fields: [contracts.clientId],
    references: [users.id],
  }),
  professional: one(professionals, {
    fields: [contracts.professionalId],
    references: [professionals.id],
  }),
  payments: many(payments),
  review: one(reviews, {
    fields: [contracts.id],
    references: [reviews.contractId],
  }),
  disputes: many(disputes),
}));
