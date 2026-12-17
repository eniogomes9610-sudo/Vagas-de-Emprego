export interface ServiceCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  iconName: string;
  defaultLeadFeeKz: number;
}

export interface ServiceItem {
  id: number;
  professionalId: number;
  categoryId: number;
  title: string;
  description: string;
  pricingType: 'fixed' | 'hourly' | 'quote';
  basePriceKz: number;
  estimatedDuration: string | null;
  province: string;
  municipality: string;
  imageUrl: string | null;
  isActive: boolean;
}

export interface PortfolioItem {
  id: number;
  professionalId: number;
  title: string;
  description: string | null;
  imageUrl: string;
  categoryLabel: string | null;
  completedYear: number | null;
}

export interface ReviewItem {
  id: number;
  professionalId?: number;
  rating: number;
  punctualityRating: number;
  qualityRating: number;
  comment: string;
  createdAt: string;
  reviewerName?: string;
  contractCode?: string | null;
  serviceTitle?: string | null;
}

export interface MarketplaceProfessional {
  id: number;
  userId: number;
  businessName: string;
  headline: string;
  bio: string;
  primaryCategoryId: number;
  categoryName: string;
  categorySlug: string;
  country: string;
  province: string;
  municipality: string;
  address: string | null;
  servesDiaspora: boolean;
  yearsExperience: number;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  planTier: 'free' | 'pro' | 'enterprise';
  isFeatured: boolean;
  ratingAvg: number;
  ratingCount: number;
  completedContracts: number;
  coverImageUrl: string | null;
  ownerName: string;
  minPriceKz: number | null;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  reviews: ReviewItem[];
}

export interface SponsoredAdItem {
  id: number;
  professionalId: number | null;
  title: string;
  tagline: string;
  province: string;
  categorySlug: string | null;
  businessName: string | null;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  role: 'client' | 'professional' | 'candidate' | 'admin';
  province: string | null;
  municipality: string | null;
  isBlocked: boolean;
  blockReason: string | null;
  registrationCompleted: boolean;
  accessPlanTier: string | null;
  accessPlanStatus: 'pending_payment' | 'active' | 'expired';
  accessPlanPaidAt: string | null;
  accessPlanExpiresAt: string | null;
  hasActiveAccess: boolean;
}

export interface ProfessionalProfile {
  id: number;
  userId: number;
  businessName: string;
  headline: string;
  bio: string;
  primaryCategoryId: number;
  country?: string;
  province: string;
  municipality: string;
  address: string | null;
  servesDiaspora?: boolean;
  yearsExperience: number;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  planTier: 'free' | 'pro' | 'enterprise';
  isFeatured: boolean;
  leadCredits: number;
  commissionRateBps: number;
  ratingAvg: number;
  ratingCount: number;
  completedContracts: number;
  coverImageUrl: string | null;
}

export interface ClientProposalItem {
  id: number;
  proposalCode: string;
  requestId: number;
  professionalId: number;
  professionalName: string;
  professionalUserId: number;
  professionalRating: number;
  professionalVerified: string;
  proposedPriceKz: number;
  estimatedDays: number;
  scopeMessage: string;
  validUntil: string | null;
  status: string;
  createdAt: string;
}

export interface ClientRequestItem {
  id: number;
  requestCode: string;
  clientId: number;
  targetProfessionalId: number | null;
  categoryId: number;
  categoryName: string;
  title: string;
  description: string;
  country?: string;
  province: string;
  municipality: string;
  addressDetails: string | null;
  isDiasporaOrder?: boolean;
  preferredCurrency?: string;
  budgetMinKz: number | null;
  budgetMaxKz: number | null;
  preferredDate: string | null;
  urgency: string;
  status: string;
  leadFeeKz: number;
  createdAt: string;
  proposals: ClientProposalItem[];
  contract: { id: number; contractCode: string; status: string } | null;
}

export interface OpportunityItem {
  id: number;
  requestCode: string;
  clientId: number;
  clientName: string;
  categoryId: number;
  categoryName: string;
  title: string;
  description: string;
  country?: string;
  province: string;
  municipality: string;
  isDiasporaOrder?: boolean;
  preferredCurrency?: string;
  budgetMinKz: number | null;
  budgetMaxKz: number | null;
  preferredDate: string | null;
  urgency: string;
  status: string;
  leadFeeKz: number;
  isDirectRequest: boolean;
  myProposal: {
    id: number;
    proposalCode: string;
    proposedPriceKz: number;
    status: string;
  } | null;
  createdAt: string;
}

export interface ContractItem {
  id: number;
  contractCode: string;
  requestId: number;
  requestCode: string;
  requestTitle: string;
  province: string;
  municipality: string;
  proposalId: number;
  proposalCode: string;
  estimatedDays: number;
  scopeMessage: string;
  clientId: number;
  clientName: string;
  professionalId: number;
  professionalName: string;
  professionalUserId: number;
  agreedPriceKz: number;
  commissionRateBps: number;
  platformCommissionKz: number;
  professionalNetKz: number;
  status: string;
  payoutStatus?: string;
  completionPin?: string | null;
  receiptHash?: string | null;
  escrowLockedAt?: string | null;
  viewerRole: 'client' | 'professional' | 'other';
  startedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  createdAt: string;
  payments: Array<{
    id: number;
    transactionRef: string;
    provider: string;
    currency: string;
    originalAmount: number;
    exchangeRateToKz: number;
    grossAmountKz: number;
    commissionAmountKz: number;
    netAmountKz: number;
    status: string;
    createdAt: string;
  }>;
  review: ReviewItem | null;
  disputes: Array<{
    id: number;
    disputeCode: string;
    reason: string;
    status: string;
    adminResolutionNotes: string | null;
  }>;
}

export interface CommissionNotificationItem {
  id: number;
  recipientUserId: number | null;
  paymentId: number | null;
  contractCode: string | null;
  transactionRef: string;
  paymentType: string;
  currency: string;
  grossAmountKz: number;
  commissionRateBps: number;
  commissionAmountKz: number;
  professionalNetKz: number;
  keilaMessage: string;
  isRead: boolean;
  createdAt: string;
}

export interface SocialNetworkPostItem {
  network: 'whatsapp' | 'facebook' | 'instagram' | 'linkedin' | 'x' | 'tiktok' | 'telegram';
  networkLabel: string;
  headline: string;
  copy: string;
  hashtags: string[];
  bestTimeHint: string;
  autoStatus: 'dispatched' | 'scheduled_auto';
  dispatchedAt: string;
}

export interface SocialInviteCampaignItem {
  id: number;
  creatorUserId: number;
  inviteCode: string;
  inviteUrl: string;
  targetAudience: 'all' | 'clients' | 'professionals' | 'diaspora';
  autoShareEnabled: boolean;
  cadence: 'daily' | 'weekly' | 'on_new_service';
  posts: SocialNetworkPostItem[];
  dispatchedNetworksCount: number;
  clicksCount: number;
  lastDispatchedAt: string | null;
  createdAt: string;
}

export interface EmployerOpportunityItem {
  id: number;
  opportunityCode: string;
  companyName: string;
  sector: string;
  roleOrServiceNeed: string;
  categorySlug: string;
  region: 'angola' | 'diaspora';
  locationLabel: string;
  contractType: 'emprego_tecnico' | 'contrato_fornecedor' | 'projeto_remoto' | 'bolsa_prestadores';
  workMode: 'remoto' | 'hibrido' | 'presencial';
  salaryMinKz: number | null;
  salaryMaxKz: number | null;
  estimatedCompensation: string;
  summary: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
  discoveryMode: string;
  discoveredAt: string;
  applicationsCount: number;
  myApplication: {
    id: number;
    status: string;
    createdAt: string;
  } | null;
}

export interface CandidateJobNotificationItem {
  id: number;
  notificationCode: string;
  candidateProfileId: number;
  candidateUserId: number;
  opportunityId: number;
  companyName: string;
  sector: string;
  roleOrServiceNeed: string;
  categorySlug: string;
  region: 'angola' | 'diaspora';
  locationLabel: string;
  contractType: string;
  workMode: 'remoto' | 'hibrido' | 'presencial';
  salaryMinKz: number | null;
  salaryMaxKz: number | null;
  estimatedCompensation: string;
  matchScore: number;
  keilaTitle: string;
  keilaMessage: string;
  matchHighlights: string;
  triggerSource: string;
  candidateStatus: 'suggested' | 'interested' | 'dismissed' | 'cv_sent';
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface CandidateProfileItem {
  id: number;
  userId: number;
  desiredRole: string;
  primaryCategoryId: number;
  categoryName?: string;
  professionalSummary: string;
  yearsExperience: number;
  education: string;
  workExperience: string;
  skills: string;
  languages: string;
  availability: 'imediata' | '15_dias' | '30_dias' | 'remoto';
  workRegionPreference: 'angola' | 'diaspora' | 'both';
  country: string;
  province: string;
  municipality: string;
  cvFileUrl: string | null;
  cvFileName: string | null;
  keilaDispatchEnabled: boolean;
  profileStatus: 'ready_for_keila' | 'under_review' | 'paused';
  createdAt: string;
  updatedAt: string;
}

export interface CvDispatchItem {
  id: number;
  dispatchCode: string;
  candidateProfileId: number;
  candidateUserId: number;
  candidateName?: string;
  candidateEmail?: string;
  desiredRole?: string;
  cvFileUrl?: string | null;
  cvFileName?: string | null;
  opportunityId: number;
  companyName: string;
  sector: string;
  roleOrServiceNeed: string;
  locationLabel: string;
  region: string;
  workMode?: 'remoto' | 'hibrido' | 'presencial';
  salaryMinKz?: number | null;
  salaryMaxKz?: number | null;
  estimatedCompensation?: string;
  matchScore: number;
  keilaMatchReason: string;
  keilaCoverLetter: string;
  dispatchedChannel: string;
  status: 'sent_by_keila' | 'viewed_by_employer' | 'interview_scheduled' | 'hired' | 'archived';
  dispatchedAt: string;
  updatedAt: string;
}

export interface UserPaymentPreferencesItem {
  preferredCurrency: 'AOA' | 'USD' | 'EUR' | 'BRL';
  defaultProvider:
    | 'multicaixa_express'
    | 'bank_reference'
    | 'card_gateway'
    | 'sepa_mbway_eur'
    | 'pix_brl'
    | 'wire_usd'
    | 'wise_paypal_intl';
  payoutCurrency: 'AOA' | 'USD' | 'EUR' | 'BRL';
  acceptedCurrencies: Array<'AOA' | 'USD' | 'EUR' | 'BRL'>;
  autoConvertDisplay: boolean;
  taxRateBps: number;
  urgencyFeeBps: number;
  updatedAt: string | null;
}

export interface UserPaymentMethodItem {
  id: number;
  currency: 'AOA' | 'USD' | 'EUR' | 'BRL';
  provider:
    | 'multicaixa_express'
    | 'bank_reference'
    | 'card_gateway'
    | 'sepa_mbway_eur'
    | 'pix_brl'
    | 'wire_usd'
    | 'wise_paypal_intl';
  usageScope: 'payment' | 'payout' | 'both';
  label: string;
  accountHolder: string;
  accountReference: string;
  accountReferenceMasked: string;
  bankOrNetwork: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentSettingsPayload {
  preferences: UserPaymentPreferencesItem;
  methods: UserPaymentMethodItem[];
  platformRates: {
    defaultCommissionBps: number;
    proCommissionBps: number;
    enterpriseCommissionBps: number;
    profileBoostPriceKz: number;
    defaultLeadFeeKz: number;
    effectiveCommissionBps: number;
    planTier: 'free' | 'pro' | 'enterprise' | null;
  };
}

export type ActiveSection =
  | 'explore'
  | 'employers'
  | 'client'
  | 'professional'
  | 'candidate'
  | 'messages'
  | 'ai'
  | 'admin';
