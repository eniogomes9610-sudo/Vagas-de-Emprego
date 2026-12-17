import { formatAmountFromKz, type CurrencyCode } from './currencies.ts';

export const ANGOLA_PROVINCES_MUNICIPALITIES: Record<string, string[]> = {
  Luanda: [
    'Luanda',
    'Talatona',
    'Kilamba Kiaxi',
    'Belas',
    'Viana',
    'Cacuaco',
    'Cazenga',
    'Icolo e Bengo',
    'Quiçama',
  ],
  Benguela: ['Benguela', 'Lobito', 'Catumbela', 'Baía Farta', 'Ganda', 'Cubal'],
  Huíla: ['Lubango', 'Matala', 'Humpata', 'Chibia', 'Quipungo'],
  Huambo: ['Huambo', 'Caála', 'Bailundo', 'Longonjo', 'Ukuma'],
  Cabinda: ['Cabinda', 'Cacongo', 'Buco-Zau', 'Belize'],
  Namibe: ['Moçâmedes', 'Tômbwa', 'Bibala', 'Camucuio'],
  Malanje: ['Malanje', 'Cacuso', 'Calandula', 'Cangandala'],
  Uíge: ['Uíge', 'Negage', 'Maquela do Zombo', 'Sanza Pombo'],
  CuanzaSul: ['Sumbe', 'Porto Amboim', 'Gabela', 'Waku-Kungo'],
};

export const DIASPORA_REGIONS_CITIES: Record<string, string[]> = {
  Portugal: ['Lisboa', 'Porto', 'Amadora', 'Sintra', 'Almada', 'Braga', 'Coimbra', 'Faro'],
  Brasil: ['São Paulo', 'Rio de Janeiro', 'Belo Horizonte', 'Salvador', 'Curitiba', 'Brasília'],
  ReinoUnido: ['Londres', 'Manchester', 'Birmingham', 'Leeds'],
  Franca: ['Paris', 'Lyon', 'Marselha', 'Bordéus'],
  EstadosUnidos: ['Houston', 'Nova Iorque', 'Washington D.C.', 'Boston', 'Miami'],
  AfricaDoSul: ['Joanesburgo', 'Cidade do Cabo', 'Pretória'],
  Espanha: ['Madrid', 'Barcelona', 'Valência'],
  Alemanha: ['Berlim', 'Frankfurt', 'Munique'],
  Suica: ['Genebra', 'Zurique', 'Lausana'],
};

export const PROVINCES_MUNICIPALITIES: Record<string, string[]> = {
  ...ANGOLA_PROVINCES_MUNICIPALITIES,
  ...DIASPORA_REGIONS_CITIES,
};

export const PROVINCE_LABELS: Record<string, string> = {
  // Angola
  Luanda: 'Luanda',
  Benguela: 'Benguela',
  Huíla: 'Huíla',
  Huambo: 'Huambo',
  Cabinda: 'Cabinda',
  Namibe: 'Namibe',
  Malanje: 'Malanje',
  Uíge: 'Uíge',
  CuanzaSul: 'Cuanza Sul',
  // Diáspora
  Portugal: 'Portugal (Diáspora)',
  Brasil: 'Brasil (Diáspora)',
  ReinoUnido: 'Reino Unido (Diáspora)',
  Franca: 'França (Diáspora)',
  EstadosUnidos: 'Estados Unidos (Diáspora)',
  AfricaDoSul: 'África do Sul (Diáspora)',
  Espanha: 'Espanha (Diáspora)',
  Alemanha: 'Alemanha (Diáspora)',
  Suica: 'Suíça (Diáspora)',
};

export const COUNTRY_NAME_BY_REGION: Record<string, string> = {
  Portugal: 'Portugal',
  Brasil: 'Brasil',
  ReinoUnido: 'Reino Unido',
  Franca: 'França',
  EstadosUnidos: 'Estados Unidos',
  AfricaDoSul: 'África do Sul',
  Espanha: 'Espanha',
  Alemanha: 'Alemanha',
  Suica: 'Suíça',
};

export const ANGOLA_PROVINCES = Object.keys(ANGOLA_PROVINCES_MUNICIPALITIES);
export const DIASPORA_REGIONS = Object.keys(DIASPORA_REGIONS_CITIES);
export const PROVINCES = Object.keys(PROVINCES_MUNICIPALITIES);

export function isDiasporaProvince(province: string): boolean {
  return Object.prototype.hasOwnProperty.call(DIASPORA_REGIONS_CITIES, province);
}

export function getCountryForProvince(province: string): string {
  return COUNTRY_NAME_BY_REGION[province] ?? 'Angola';
}

export function formatKz(
  amount: number | null | undefined,
  currency: CurrencyCode = 'AOA',
): string {
  return formatAmountFromKz(amount, currency);
}

export const PROFESSIONAL_PLANS = [
  {
    id: 'free',
    name: 'Essencial',
    audience: 'Para técnicos independentes a começar',
    monthlyPriceKz: 0,
    commissionRatePercent: 10,
    commissionRateBps: 1000,
    includedLeadCredits: 5,
    maxServices: 4,
    featuredBoostIncluded: false,
    features: [
      'Perfil profissional verificado (Angola e Diáspora)',
      'Até 4 serviços publicados com portfólio',
      'Comissão de 10% por contrato concluído',
      'Receba pagamentos em Kz, USD, EUR e BRL',
    ],
  },
  {
    id: 'pro',
    name: 'Profissional',
    audience: 'Para especialistas com procura constante',
    monthlyPriceKz: 18500,
    commissionRatePercent: 6,
    commissionRateBps: 600,
    includedLeadCredits: 25,
    maxServices: 20,
    featuredBoostIncluded: true,
    features: [
      'Comissão reduzida para 6% por serviço',
      'Destaque prioritário em Angola e na Diáspora',
      '25 créditos mensais para pedidos qualificados',
      'Portfólio ilimitado e recebimentos multi-moeda',
    ],
  },
  {
    id: 'enterprise',
    name: 'Empresa',
    audience: 'Para equipas e empresas de serviços',
    monthlyPriceKz: 49000,
    commissionRatePercent: 4,
    commissionRateBps: 400,
    includedLeadCredits: 80,
    maxServices: 100,
    featuredBoostIncluded: true,
    features: [
      'Comissão mínima de 4% sobre contratos',
      'Espaço patrocinado e destaque regional/diáspora',
      '80 créditos mensais para concursos e orçamentos',
      'Gestão multi-serviço com suporte dedicado',
    ],
  },
] as const;

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  open: 'Aberto a propostas',
  proposals_received: 'Propostas recebidas',
  contracted: 'Contratado',
  cancelled: 'Cancelado',
};

export const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  submitted: 'Submetida',
  accepted: 'Aceite',
  rejected: 'Recusada',
  withdrawn: 'Retirada',
};

export const CONTRACT_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Aguarda pagamento',
  funded_in_escrow: 'Pago em garantia',
  in_progress: 'Em execução',
  delivered: 'Entregue p/ validação',
  completed: 'Concluído',
  disputed: 'Em reclamação',
  cancelled: 'Cancelado',
};

export const DISPUTE_STATUS_LABELS: Record<string, string> = {
  open: 'Aberta',
  under_review: 'Em análise',
  resolved_refund_client: 'Resolvida (Reembolso ao cliente)',
  resolved_release_pro: 'Resolvida (Libertado ao profissional)',
  closed: 'Encerrada',
};

export const PAYMENT_PROVIDER_LABELS: Record<string, string> = {
  multicaixa_express: 'Multicaixa Express (AOA)',
  bank_reference: 'Referência Bancária EMIS (AOA)',
  card_gateway: 'Cartão Visa / Mastercard',
  sepa_mbway_eur: 'MB WAY / SEPA (EUR)',
  pix_brl: 'PIX Brasil (BRL)',
  wire_usd: 'Transferência ACH / Wire (USD)',
  wise_paypal_intl: 'Wise / PayPal Diáspora',
};

export const ACCESS_PLANS = [
  {
    id: 'access_candidate',
    name: 'Plano Acesso Candidato',
    badge: 'Candidatos a Vagas · Envio IA Keila',
    recommendedFor: 'candidate',
    durationDays: 30,
    priceKz: 7500,
    professionalPlanTier: 'free',
    summary: 'Crie o seu Perfil Profissional e CV na plataforma. A IA Keila analisa e envia o seu CV diretamente às empresas com vagas abertas.',
    features: [
      'Criação do Perfil Profissional estruturado e anexo de CV (PDF/Imagem)',
      'Envio exclusivo do seu CV às empresas empregadoras pela plataforma via IA Keila',
      'Carta de apresentação institucional redigida pela IA Keila para cada vaga',
      'Acompanhamento em tempo real dos envios e respostas das empresas',
    ],
  },
  {
    id: 'access_client',
    name: 'Plano Acesso Cliente',
    badge: 'Para Clientes e Contratantes',
    recommendedFor: 'client',
    durationDays: 30,
    priceKz: 5000,
    professionalPlanTier: 'free',
    summary: 'Acesso total ao diretório verificado, pedidos de orçamento e garantia de pagamentos.',
    features: [
      'Acesso completo a profissionais verificados em Angola e na Diáspora',
      'Pedidos de orçamento ilimitados e comparação de propostas',
      'Chat interno seguro e pagamentos protegidos em Kz, USD, EUR e BRL',
      'Proteção contra disputas com mediação administrativa',
    ],
  },
  {
    id: 'access_pro',
    name: 'Plano Acesso Profissional',
    badge: 'Mais Escolhido · Prestadores',
    recommendedFor: 'professional',
    durationDays: 30,
    priceKz: 18500,
    professionalPlanTier: 'pro',
    summary: 'Cadastro completo + perfil profissional ativo, comissão reduzida (6%) e gestão de propostas.',
    features: [
      'Tudo do Plano Cliente + ativação imediata do Portal Profissional',
      'Comissão reduzida para 6% por contrato + 25 créditos para propostas',
      'Acesso ao Radar de Empresas Empregadoras IA (Angola e Diáspora)',
      'Notificações financeiras da IA Keila e Partilha Automática de Convites',
    ],
  },
  {
    id: 'access_enterprise',
    name: 'Plano Acesso Empresa',
    badge: 'Empresas & Equipas',
    recommendedFor: 'professional',
    durationDays: 30,
    priceKz: 49000,
    professionalPlanTier: 'enterprise',
    summary: 'Para empresas de serviços com prioridade máxima, comissão mínima (4%) e destaque regional.',
    features: [
      'Comissão mínima de 4% sobre contratos adjudicados',
      '80 créditos mensais para concursos, pedidos B2B e orçamentos',
      'Destaque prioritário em Angola e Diáspora + campanhas patrocinadas',
      'Acompanhamento comercial prioritário com a equipa EMK Business',
    ],
  },
] as const;

export type AccessPlanId = (typeof ACCESS_PLANS)[number]['id'];

export const ACCESS_PLAN_LABELS: Record<string, string> = {
  access_candidate: 'Acesso Candidato (30d)',
  access_client: 'Acesso Cliente (30d)',
  access_pro: 'Acesso Profissional (30d)',
  access_enterprise: 'Acesso Empresa (30d)',
  admin_owner: 'Administrador Principal',
};

export const CV_DISPATCH_STATUS_LABELS: Record<string, string> = {
  sent_by_keila: 'Enviado pela IA Keila',
  viewed_by_employer: 'Recebido pela Empresa',
  interview_scheduled: 'Entrevista Solicitada',
  hired: 'Selecionado / Contratado',
  archived: 'Processo Encerrado',
};

export const PAYMENT_TYPE_LABELS: Record<string, string> = {
  access_plan: 'Cadastro e Plano de Acesso',
  contract_escrow: 'Pagamento de Contrato (Garantia)',
  professional_payout: 'Liquidação ao Profissional',
  plan_subscription: 'Subscrição de Plano Profissional',
  profile_boost: 'Destaque de Perfil',
  qualified_lead_fee: 'Taxa de Oportunidade Qualificada',
  sponsored_ad: 'Campanha Publicitária',
};

export const WORK_MODE_LABELS: Record<string, string> = {
  remoto: 'Remoto',
  hibrido: 'Híbrido',
  presencial: 'Presencial',
};

export const WORK_MODE_OPTIONS = [
  { id: 'all', label: 'Todas as modalidades' },
  { id: 'remoto', label: 'Remoto' },
  { id: 'hibrido', label: 'Híbrido' },
  { id: 'presencial', label: 'Presencial' },
] as const;

export const SALARY_BAND_OPTIONS = [
  { id: 'all', label: 'Todas as faixas salariais', minKz: null, maxKz: null },
  { id: 'up_to_300k', label: 'Até 300.000 Kz', minKz: 0, maxKz: 300000 },
  { id: '300k_750k', label: '300.000 – 750.000 Kz', minKz: 300000, maxKz: 750000 },
  { id: '750k_1500k', label: '750.000 – 1.500.000 Kz', minKz: 750000, maxKz: 1500000 },
  { id: 'above_1500k', label: 'Acima de 1.500.000 Kz', minKz: 1500000, maxKz: null },
] as const;

export type SalaryBandId = (typeof SALARY_BAND_OPTIONS)[number]['id'];

export const CANDIDATE_NOTIFICATION_STATUS_LABELS: Record<string, string> = {
  suggested: 'Sugestão IA Keila',
  interested: 'Interesse confirmado · Prioridade CV',
  cv_sent: 'CV enviado pela IA Keila',
  dismissed: 'Dispensada',
};

