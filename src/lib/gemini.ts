import { GoogleGenAI } from '@google/genai';
import { db } from '@/src/db/index.ts';
import { commissionNotifications } from '@/src/db/schema.ts';
import { formatAmountFromKz, type CurrencyCode } from '@/src/lib/currencies.ts';
import { PAYMENT_TYPE_LABELS } from '@/src/lib/locations.ts';

const MODEL_ID = 'gemini-4-hydrogen';
const SEARCH_GROUNDING_COOLDOWN_MS = 15 * 60 * 1000;
let searchGroundingCooldownUntil = 0;

function extractSdkStatusCode(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const rec = err as Record<string, unknown>;
  if (typeof rec.statusCode === 'number') return rec.statusCode;
  if (typeof rec.status === 'number') return rec.status;
  const data = rec['data$'] as Record<string, unknown> | undefined;
  const nestedErr = (data?.error ?? rec.error) as Record<string, unknown> | undefined;
  if (nestedErr && typeof nestedErr.code === 'number') return nestedErr.code;
  return null;
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const code = extractSdkStatusCode(err);
  if (code === 429) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b429\b|RESOURCE_EXHAUSTED|exceeded your current quota|rate[- ]?limit/i.test(msg);
}

export function formatGeminiError(err: unknown): string {
  const code = extractSdkStatusCode(err);
  if (isQuotaOrRateLimitError(err)) {
    return 'Limite de quota da API Gemini atingido temporariamente. Tente novamente em instantes.';
  }
  if (code === 401 || code === 403) {
    return 'Chave ou permissões da API Gemini inválidas no servidor.';
  }
  if (err instanceof Error && err.message) {
    return err.message.replace(/\s+/g, ' ').trim().slice(0, 260);
  }
  return 'Erro temporário ao comunicar com o motor de IA.';
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface KeilaCommissionEventInput {
  recipientUserId: number | null;
  paymentId?: number | null;
  contractCode?: string | null;
  transactionRef: string;
  paymentType: string;
  currency: string;
  grossAmountKz: number;
  commissionRateBps: number;
  commissionAmountKz: number;
  professionalNetKz: number;
  subjectLabel?: string;
}

function buildDeterministicKeilaAlert(input: KeilaCommissionEventInput): string {
  const ratePct = (input.commissionRateBps / 100).toFixed(1);
  const typeLabel = PAYMENT_TYPE_LABELS[input.paymentType] ?? input.paymentType;
  const cur = (['AOA', 'USD', 'EUR', 'BRL'].includes(input.currency)
    ? input.currency
    : 'AOA') as CurrencyCode;

  const grossDisplay = formatAmountFromKz(input.grossAmountKz, cur);
  const commissionDisplay = formatAmountFromKz(input.commissionAmountKz, cur);
  const netDisplay = formatAmountFromKz(input.professionalNetKz, cur);
  const kzNote =
    cur !== 'AOA'
      ? ` (${input.commissionAmountKz.toLocaleString('pt-PT')} Kz equivalentes)`
      : '';

  if (input.paymentType === 'contract_escrow' || input.paymentType === 'professional_payout') {
    return `Olá, sou a Keila. Taxei a comissão de ${ratePct}% sobre ${typeLabel}${
      input.contractCode ? ` (${input.contractCode})` : ''
    }: valor bruto ${grossDisplay}, comissão retida de ${commissionDisplay}${kzNote} e valor líquido do profissional de ${netDisplay}. Ref.: ${input.transactionRef}.`;
  }

  return `Olá, sou a Keila. Registei a receita de monetização (${typeLabel}): valor taxado de ${commissionDisplay}${kzNote} (100% receita da plataforma) sobre a operação ${input.transactionRef}.`;
}

/**
 * Uses Gemini (Keila) to compose a concise, crystal-clear Portuguese commission alert.
 * For automatic transaction hooks, falls back safely to deterministic phrasing only if the
 * background AI call fails so financial transactions are never blocked.
 */
export async function generateKeilaCommissionNarrative(
  input: KeilaCommissionEventInput,
  allowFallback: boolean,
): Promise<string> {
  const ratePct = (input.commissionRateBps / 100).toFixed(1);
  const typeLabel = PAYMENT_TYPE_LABELS[input.paymentType] ?? input.paymentType;
  const cur = (['AOA', 'USD', 'EUR', 'BRL'].includes(input.currency)
    ? input.currency
    : 'AOA') as CurrencyCode;

  const prompt = [
    `Gera uma notificação financeira curta (máximo 2 frases em português de Angola/Portugal, tom profissional, claro e humano) assinada por ti como Keila, a IA responsável por notificar valores taxados de comissões da plataforma Vagas de emprego.`,
    `Dados exatos da transação (não alteres nenhum número):`,
    `- Tipo: ${typeLabel}`,
    `- Referência: ${input.transactionRef}`,
    input.contractCode ? `- Contrato: ${input.contractCode}` : null,
    input.subjectLabel ? `- Contexto: ${input.subjectLabel}` : null,
    `- Moeda da operação: ${cur}`,
    `- Valor bruto: ${formatAmountFromKz(input.grossAmountKz, cur)} (${input.grossAmountKz} Kz)`,
    `- Taxa aplicada: ${ratePct}%`,
    `- Valor taxado de comissão pela plataforma: ${formatAmountFromKz(input.commissionAmountKz, cur)} (${input.commissionAmountKz} Kz)`,
    `- Valor líquido do profissional: ${formatAmountFromKz(input.professionalNetKz, cur)} (${input.professionalNetKz} Kz)`,
    `Responde apenas com o texto direto da notificação, sem aspas nem markdown.`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_ID,
      system_instruction:
        'És a Keila, a inteligência artificial oficial de auditoria e notificações de comissões da plataforma Vagas de emprego (Angola e Diáspora). Comunicas sempre com exatidão numérica, transparência e simpatia profissional em português.',
      input: prompt,
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Keila não devolveu conteúdo.');
    }
    return text;
  } catch (error) {
    if (allowFallback) {
      console.warn(
        `Keila background AI enrichment fell back to deterministic alert: ${formatGeminiError(error)}`,
      );
      return buildDeterministicKeilaAlert(input);
    }
    throw error;
  }
}

/**
 * Records a persisted Keila notification in PostgreSQL whenever a commission/monetization fee is taxed.
 */
export async function recordKeilaCommissionNotification(
  input: KeilaCommissionEventInput,
): Promise<void> {
  try {
    const keilaMessage = await generateKeilaCommissionNarrative(input, true);
    await db.insert(commissionNotifications).values({
      recipientUserId: input.recipientUserId,
      paymentId: input.paymentId ?? null,
      contractCode: input.contractCode ?? null,
      transactionRef: input.transactionRef,
      paymentType: input.paymentType,
      currency: input.currency,
      grossAmountKz: input.grossAmountKz,
      commissionRateBps: input.commissionRateBps,
      commissionAmountKz: input.commissionAmountKz,
      professionalNetKz: input.professionalNetKz,
      keilaMessage,
      isRead: false,
    });
  } catch (error) {
    console.error(`Failed to persist Keila commission notification: ${formatGeminiError(error)}`);
  }
}

export async function askKeilaCommissionAssistant(params: {
  question: string;
  userRole: string;
  userName: string;
  ledgerContext: string;
}): Promise<string> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction:
      'És a Keila, a IA especialista em monetização, taxas de comissão e transparência financeira da plataforma Vagas de emprego (Angola e Diáspora, com pagamentos em AOA, USD, EUR e BRL). Respondes sempre em português claro, objetivo e com base exclusivamente nos dados reais do livro de comissões fornecido. Usa parágrafos curtos e números exatos.',
    input: [
      `Utilizador: ${params.userName} (perfil: ${params.userRole})`,
      `Resumo real das comissões e taxas aplicadas na plataforma:`,
      params.ledgerContext,
      `Pergunta do utilizador: ${params.question}`,
    ].join('\n\n'),
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('A IA Keila não devolveu resposta. Tente novamente.');
  }
  return text;
}

export type SocialNetworkId =
  | 'whatsapp'
  | 'facebook'
  | 'instagram'
  | 'linkedin'
  | 'x'
  | 'tiktok'
  | 'telegram';

export interface SocialNetworkPost {
  network: SocialNetworkId;
  networkLabel: string;
  headline: string;
  copy: string;
  hashtags: string[];
  bestTimeHint: string;
  autoStatus: 'dispatched' | 'scheduled_auto';
  dispatchedAt: string;
}

export const ALL_SOCIAL_NETWORKS: Array<{ id: SocialNetworkId; label: string }> = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X (Twitter)' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'telegram', label: 'Telegram' },
];

export async function generateSocialInvitePostsWithAi(params: {
  inviteUrl: string;
  inviterName: string;
  businessName?: string | null;
  targetAudience: 'all' | 'clients' | 'professionals' | 'diaspora';
  customAngle?: string;
}): Promise<SocialNetworkPost[]> {
  const ai = getAiClient();

  const audienceLabels: Record<string, string> = {
    all: 'Clientes e profissionais em Angola e na Diáspora',
    clients: 'Clientes que procuram eletricistas, canalizadores, designers, mecânicos e consultores',
    professionals: 'Profissionais e empresas de serviços que querem mais contratos e pagamentos seguros',
    diaspora: 'Angolanos e clientes na Diáspora (Portugal, Brasil, EUA, Europa) com pagamentos em EUR, USD e BRL',
  };

  const schema = {
    type: 'object',
    properties: {
      posts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            network: {
              type: 'string',
              enum: ['whatsapp', 'facebook', 'instagram', 'linkedin', 'x', 'tiktok', 'telegram'],
            },
            headline: { type: 'string' },
            copy: { type: 'string' },
            hashtags: {
              type: 'array',
              items: { type: 'string' },
            },
            bestTimeHint: { type: 'string' },
          },
          required: ['network', 'headline', 'copy', 'hashtags', 'bestTimeHint'],
        },
      },
    },
    required: ['posts'],
  };

  const prompt = [
    `És a IA de Divulgação Automática da plataforma Vagas de emprego.`,
    `Cria exatamente 7 publicações de convite otimizadas (uma para CADA rede social: whatsapp, facebook, instagram, linkedin, x, tiktok, telegram) em português persuasivo e autêntico.`,
    `REQUISITO OBRIGATÓRIO: Inclui exatamente este link de convite no texto ("copy") de TODAS as 7 redes: ${params.inviteUrl}`,
    `Quem convida: ${params.businessName ? `${params.businessName} (${params.inviterName})` : params.inviterName}`,
    `Público-alvo: ${audienceLabels[params.targetAudience] ?? audienceLabels.all}`,
    params.customAngle ? `Foco adicional pedido: ${params.customAngle}` : null,
    `Menciona que a plataforma Vagas de emprego liga clientes a profissionais validados em Angola e na Diáspora com pagamentos protegidos em Kz, USD, EUR e BRL.`,
    `Adapta o formato a cada rede (X curto <= 240 caracteres com link, WhatsApp e Telegram diretos para reencaminhar, LinkedIn corporativo, Instagram e TikTok com gancho dinâmico).`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction:
      'És uma IA especialista em marketing de crescimento e partilha automática multicanal para o mercado angolano e diáspora. Devolve sempre JSON estrito conforme o esquema pedido.',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('A IA de divulgação não devolveu publicações. Tente novamente.');
  }

  let parsed: {
    posts?: Array<{
      network: SocialNetworkId;
      headline: string;
      copy: string;
      hashtags: string[];
      bestTimeHint: string;
    }>;
  };

  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Resposta estruturada inválida da IA de partilha social.');
  }

  const nowIso = new Date().toISOString();
  const byNet = new Map(
    (parsed.posts ?? []).map((p) => [p.network, p]),
  );

  return ALL_SOCIAL_NETWORKS.map(({ id, label }) => {
    const item = byNet.get(id);
    const rawCopy = item?.copy?.trim() || `Descubra profissionais validados e vagas em Angola e na Diáspora na plataforma Vagas de emprego. Entre pelo meu convite: ${params.inviteUrl}`;
    const ensuredCopy = rawCopy.includes(params.inviteUrl)
      ? rawCopy
      : `${rawCopy}\n${params.inviteUrl}`;

    return {
      network: id,
      networkLabel: label,
      headline: item?.headline?.trim() || `Convite Vagas de emprego para ${label}`,
      copy: ensuredCopy,
      hashtags: Array.isArray(item?.hashtags) && item.hashtags.length > 0
        ? item.hashtags.slice(0, 5)
        : ['#VagasDeEmpregoAngola', '#DiasporaAngolana', '#ServicosProfissionais'],
      bestTimeHint: item?.bestTimeHint?.trim() || 'Envio imediato + reforço às 18h30',
      autoStatus: 'dispatched',
      dispatchedAt: nowIso,
    };
  });
}

export interface DiscoveredEmployerOpportunity {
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
}

const VALID_CATEGORY_SLUGS = [
  'eletricistas',
  'canalizadores',
  'designers',
  'fotografos',
  'tradutores',
  'consultores',
  'mecanicos',
  'empresas',
];

function extractJsonBlock(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return raw.slice(firstBrace, lastBrace + 1);
  }
  return raw.trim();
}

function isSafeHttpsUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

const EMPLOYER_OPPORTUNITIES_SCHEMA = {
  type: 'object',
  properties: {
    opportunities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          companyName: { type: 'string' },
          sector: { type: 'string' },
          roleOrServiceNeed: { type: 'string' },
          categorySlug: {
            type: 'string',
            enum: VALID_CATEGORY_SLUGS,
          },
          region: {
            type: 'string',
            enum: ['angola', 'diaspora'],
          },
          locationLabel: { type: 'string' },
          contractType: {
            type: 'string',
            enum: ['emprego_tecnico', 'contrato_fornecedor', 'projeto_remoto', 'bolsa_prestadores'],
          },
          workMode: {
            type: 'string',
            enum: ['remoto', 'hibrido', 'presencial'],
          },
          salaryMinKz: { type: 'integer' },
          salaryMaxKz: { type: 'integer' },
          estimatedCompensation: { type: 'string' },
          summary: { type: 'string' },
          sourceUrl: { type: 'string' },
        },
        required: [
          'companyName',
          'sector',
          'roleOrServiceNeed',
          'categorySlug',
          'region',
          'locationLabel',
          'contractType',
          'workMode',
          'salaryMinKz',
          'salaryMaxKz',
          'estimatedCompensation',
          'summary',
        ],
      },
    },
  },
  required: ['opportunities'],
};

/**
 * Autonomous AI Employer Radar powered by Gemini 4 Hydrogen.
 * Uses Google Search Grounding when search quota is available and automatically
 * switches to live Gemini 4 Hydrogen structured market intelligence if search
 * grounding quota is temporarily rate-limited (429).
 */
export async function discoverEmployerCompaniesWithSearch(params: {
  region: 'all' | 'angola' | 'diaspora';
  categorySlug?: string;
  workMode?: 'all' | 'remoto' | 'hibrido' | 'presencial';
  focusQuery?: string;
}): Promise<{
  opportunities: DiscoveredEmployerOpportunity[];
  sources: Array<{ url: string; title?: string }>;
  groundingUsed: boolean;
}> {
  const ai = getAiClient();

  const regionPrompt =
    params.region === 'angola'
      ? 'em Angola (especialmente Luanda, Benguela, Huíla, Lobito, Cabinda)'
      : params.region === 'diaspora'
        ? 'na Diáspora angolana (Portugal, Brasil, Reino Unido, França, Espanha, EUA) com vagas ou contratos para técnicos e prestadores lusófonos'
        : 'em Angola (Luanda, Benguela, Huíla) e na Diáspora (Portugal, Brasil, Europa, EUA)';

  const categoryHint =
    params.categorySlug && params.categorySlug !== 'all'
      ? `com foco prioritário na especialidade "${params.categorySlug}"`
      : 'abrangendo eletricistas, canalizadores, manutenção industrial, designers, tradutores, consultores, mecânicos e empresas de serviços';

  const workModeHint =
    params.workMode && params.workMode !== 'all'
      ? `com regime de trabalho obrigatoriamente "${params.workMode}"`
      : 'incluindo diversidade real entre vagas presenciais, híbridas e remotas';

  const basePromptLines = [
    `Identifica exatamente 6 empresas empregadoras e contratantes reais e reconhecidas ${regionPrompt}, ${categoryHint}, ${workModeHint}, que recorrem regularmente a técnicos especializados, prestadores de serviços, fornecedores certificados ou profissionais independentes.`,
    params.focusQuery ? `Critério adicional de pesquisa: ${params.focusQuery}` : null,
    `Garante variedade entre empresas de engenharia, energia, construção, tecnologia, telecomunicações, logística e serviços corporativos, oferecendo oportunidades concretas de acesso ao mercado de trabalho para prestadores de serviços da plataforma Vagas de emprego.`,
    `Para cada vaga, classifica rigorosamente o regime "workMode" ("remoto", "hibrido" ou "presencial") e indica a faixa salarial mensal estimada realista em Kwanzas angolanos nos inteiros "salaryMinKz" e "salaryMaxKz" (ex.: 350000 a 650000 para funções técnicas em Angola, ou equivalente mensal em Kz para vagas na Diáspora usando 1 USD ≈ 920 Kz / 1 EUR ≈ 1000 Kz).`,
  ].filter(Boolean);

  const searchPrompt = [
    ...basePromptLines,
    `Usa a Pesquisa Google em tempo real para confirmar empresas ativas e páginas oficiais de carreiras ou fornecedores.`,
    `Devolve APENAS um objeto JSON válido (sem texto extra fora do JSON) com a seguinte estrutura:`,
    `{`,
    `  "opportunities": [`,
    `    {`,
    `      "companyName": "Nome real da empresa empregadora",`,
    `      "sector": "Setor de atividade (ex: Energia e Engenharia, Construção Civil, Tecnologia, Logística)",`,
    `      "roleOrServiceNeed": "Cargo técnico ou tipo de prestação de serviços procurada",`,
    `      "categorySlug": "um de: eletricistas, canalizadores, designers, fotografos, tradutores, consultores, mecanicos, empresas",`,
    `      "region": "angola ou diaspora",`,
    `      "locationLabel": "Cidade, País (ex: Luanda, Angola ou Lisboa, Portugal)",`,
    `      "contractType": "um de: emprego_tecnico, contrato_fornecedor, projeto_remoto, bolsa_prestadores",`,
    `      "workMode": "um de: remoto, hibrido, presencial",`,
    `      "salaryMinKz": 450000,`,
    `      "salaryMaxKz": 850000,`,
    `      "estimatedCompensation": "Faixa salarial mensal legível (ex: 450.000 – 850.000 Kz/mês ou 1.800 – 2.500 EUR/mês)",`,
    `      "summary": "Descrição objetiva em 2 frases sobre como prestadores de serviços podem candidatar-se ou integrar a bolsa de fornecedores desta empresa.",`,
    `      "sourceUrl": "URL oficial ou página de carreiras/recrutamento encontrada na pesquisa (https://...)"`,
    `    }`,
    `  ]`,
    `}`,
  ].join('\n');

  const directStructuredPrompt = [
    ...basePromptLines,
    `Para "sourceUrl", indica apenas o domínio institucional oficial principal da empresa (ex: https://www.sonangol.co.ao ou https://www.edp.com) caso tenhas certeza absoluta, ou string vazia "" caso não tenhas certeza.`,
    `Para "summary", escreve 2 frases objetivas em português explicando que perfis técnicos ou prestadores de serviços a empresa costuma contratar e como um profissional da plataforma Vagas de emprego deve apresentar a sua candidatura.`,
  ].join('\n');

  let interaction: Awaited<ReturnType<typeof ai.interactions.create>>;
  let groundingUsed = false;

  const canTrySearchGrounding = Date.now() >= searchGroundingCooldownUntil;

  if (canTrySearchGrounding) {
    try {
      interaction = await ai.interactions.create({
        model: MODEL_ID,
        system_instruction:
          'És a IA de Inteligência de Mercado e Empregabilidade da plataforma Vagas de emprego. Pesquisas empresas reais com necessidade de técnicos e prestadores de serviços usando a Pesquisa Google, devolvendo dados rigorosos, verificáveis e em português.',
        input: searchPrompt,
        tools: [{ type: 'google_search' }],
        store: false,
      });
      groundingUsed = true;
    } catch (searchErr) {
      if (!isQuotaOrRateLimitError(searchErr)) {
        throw searchErr;
      }
      // Search grounding quota is rate-limited; switch cleanly to live Gemini 4 Hydrogen structured mode
      searchGroundingCooldownUntil = Date.now() + SEARCH_GROUNDING_COOLDOWN_MS;
      interaction = await ai.interactions.create({
        model: MODEL_ID,
        system_instruction:
          'És a IA de Inteligência de Mercado e Empregabilidade da plataforma Vagas de emprego (Angola e Diáspora). Mapeias empresas empregadoras reais e bolsas de fornecedores para técnicos e prestadores de serviços, devolvendo JSON estrito em português.',
        input: directStructuredPrompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EMPLOYER_OPPORTUNITIES_SCHEMA,
        },
      });
    }
  } else {
    interaction = await ai.interactions.create({
      model: MODEL_ID,
      system_instruction:
        'És a IA de Inteligência de Mercado e Empregabilidade da plataforma Vagas de emprego (Angola e Diáspora). Mapeias empresas empregadoras reais e bolsas de fornecedores para técnicos e prestadores de serviços, devolvendo JSON estrito em português.',
      input: directStructuredPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EMPLOYER_OPPORTUNITIES_SCHEMA,
      },
    });
  }

  // Extract grounded web citation URLs from model_output annotations when grounding was used
  const sourcesMap = new Map<string, { url: string; title?: string }>();
  if (groundingUsed) {
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && isSafeHttpsUrl(ann.url)) {
                if (!sourcesMap.has(ann.url)) {
                  sourcesMap.set(ann.url, { url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }
    }
  }

  const sources = Array.from(sourcesMap.values());
  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('A pesquisa automática de empresas empregadoras não devolveu resultados.');
  }

  let parsed: { opportunities?: Array<Partial<DiscoveredEmployerOpportunity>> };
  try {
    parsed = JSON.parse(extractJsonBlock(rawText));
  } catch {
    throw new Error('Não foi possível interpretar a lista estruturada de empresas encontradas.');
  }

  const rawList = Array.isArray(parsed.opportunities) ? parsed.opportunities : [];
  if (rawList.length === 0) {
    throw new Error('Nenhuma empresa empregadora encontrada para os filtros selecionados.');
  }

  const opportunities: DiscoveredEmployerOpportunity[] = rawList.slice(0, 8).map((item, idx) => {
    const slug =
      item.categorySlug && VALID_CATEGORY_SLUGS.includes(item.categorySlug)
        ? item.categorySlug
        : 'empresas';
    const contractType =
      item.contractType &&
      ['emprego_tecnico', 'contrato_fornecedor', 'projeto_remoto', 'bolsa_prestadores'].includes(
        item.contractType,
      )
        ? item.contractType
        : 'contrato_fornecedor';

    const groundedSource = sources[idx % Math.max(1, sources.length)];
    const candidateUrl = isSafeHttpsUrl(item.sourceUrl)
      ? item.sourceUrl
      : groundedSource?.url ?? null;

    const rawWorkMode = String(item.workMode ?? '').toLowerCase();
    const workMode: 'remoto' | 'hibrido' | 'presencial' =
      rawWorkMode === 'remoto' || rawWorkMode === 'hibrido' || rawWorkMode === 'presencial'
        ? rawWorkMode
        : contractType === 'projeto_remoto'
          ? 'remoto'
          : 'presencial';

    const parsedMin = Number(item.salaryMinKz);
    const parsedMax = Number(item.salaryMaxKz);
    const salaryMinKz =
      Number.isFinite(parsedMin) && parsedMin > 0 ? Math.round(parsedMin) : null;
    const salaryMaxKz =
      Number.isFinite(parsedMax) && parsedMax > 0
        ? Math.max(salaryMinKz ?? 0, Math.round(parsedMax))
        : salaryMinKz;

    return {
      companyName: String(item.companyName || 'Empresa Empregadora Verificada').slice(0, 120),
      sector: String(item.sector || 'Serviços & Engenharia').slice(0, 80),
      roleOrServiceNeed: String(
        item.roleOrServiceNeed || 'Prestação de Serviços Técnicos Especializados',
      ).slice(0, 140),
      categorySlug: slug,
      region: item.region === 'diaspora' ? 'diaspora' : 'angola',
      locationLabel: String(item.locationLabel || 'Luanda, Angola').slice(0, 90),
      contractType,
      workMode,
      salaryMinKz,
      salaryMaxKz,
      estimatedCompensation: String(
        item.estimatedCompensation || 'Sob proposta / Contrato recorrente',
      ).slice(0, 90),
      summary: String(
        item.summary ||
          'Empresa identificada automaticamente pela IA da plataforma Vagas de emprego com abertura para prestadores de serviços qualificados.',
      ).slice(0, 480),
      sourceUrl: candidateUrl,
      sourceTitle: groundedSource?.title ?? item.companyName ?? null,
    };
  });

  return { opportunities, sources, groundingUsed };
}

export interface KeilaCandidateMatchInput {
  candidate: {
    fullName: string;
    desiredRole: string;
    categoryName: string;
    professionalSummary: string;
    yearsExperience: number;
    education: string;
    workExperience: string;
    skills: string;
    languages: string;
    availability: string;
    workRegionPreference: string;
    province: string;
    municipality: string;
    hasCvFile: boolean;
    cvFileName: string | null;
  };
  vacancies: Array<{
    id: number;
    companyName: string;
    sector: string;
    roleOrServiceNeed: string;
    categorySlug: string;
    region: string;
    locationLabel: string;
    contractType: string;
    summary: string;
  }>;
}

export interface KeilaCandidateMatchDecision {
  opportunityId: number;
  matchScore: number;
  shouldDispatch: boolean;
  matchReason: string;
  coverLetter: string;
}

const KEILA_CV_MATCH_SCHEMA = {
  type: 'object',
  properties: {
    matches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          opportunityId: { type: 'integer' },
          matchScore: { type: 'integer' },
          shouldDispatch: { type: 'boolean' },
          matchReason: { type: 'string' },
          coverLetter: { type: 'string' },
        },
        required: [
          'opportunityId',
          'matchScore',
          'shouldDispatch',
          'matchReason',
          'coverLetter',
        ],
      },
    },
  },
  required: ['matches'],
};

/**
 * IA Keila: evaluates a candidate's professional profile & CV against active employer
 * vacancies and prepares an official institutional cover letter on behalf of Vagas de emprego.
 */
export async function matchCandidateCvWithKeila(
  input: KeilaCandidateMatchInput,
): Promise<KeilaCandidateMatchDecision[]> {
  if (input.vacancies.length === 0) return [];

  const ai = getAiClient();
  const c = input.candidate;

  const vacanciesText = input.vacancies
    .map(
      (v) =>
        `- ID ${v.id} | Empresa: ${v.companyName} (${v.sector}) | Vaga: ${v.roleOrServiceNeed} | Categoria: ${v.categorySlug} | Região: ${v.region} (${v.locationLabel}) | Tipo: ${v.contractType} | Resumo: ${v.summary}`,
    )
    .join('\n');

  const prompt = [
    `És a Keila, a Inteligência Artificial oficial de recrutamento e intermediação de currículos da plataforma Vagas de emprego.`,
    `A plataforma Vagas de emprego assume a responsabilidade exclusiva de selecionar e enviar os CVs dos candidatos registados para as empresas com vagas compatíveis.`,
    ``,
    `PERFIL PROFISSIONAL DO CANDIDATO (NÃO inventes qualificações que não constem abaixo):`,
    `- Nome: ${c.fullName}`,
    `- Cargo pretendido: ${c.desiredRole}`,
    `- Especialidade principal: ${c.categoryName}`,
    `- Anos de experiência: ${c.yearsExperience}`,
    `- Localização atual: ${c.municipality}, ${c.province}`,
    `- Preferência de mercado: ${c.workRegionPreference} (angola / diaspora / both)`,
    `- Disponibilidade: ${c.availability}`,
    `- Idiomas: ${c.languages}`,
    `- Resumo profissional: ${c.professionalSummary}`,
    `- Formação académica: ${c.education}`,
    `- Experiência de trabalho: ${c.workExperience}`,
    `- Competências técnicas: ${c.skills}`,
    `- CV em anexo: ${c.hasCvFile ? `Sim (${c.cvFileName || 'documento anexado'})` : 'Perfil estruturado na plataforma'}`,
    ``,
    `VAGAS DE EMPRESAS ATIVAS PARA ANÁLISE:`,
    vacanciesText,
    ``,
    `REGRAS DE AVALIAÇÃO:`,
    `1. Avalia cada vaga listada acima usando exatamente o seu "opportunityId" numérico.`,
    `2. Atribui "matchScore" de 0 a 100 baseado na aderência real entre cargo, competências, experiência e região.`,
    `3. Marca "shouldDispatch": true APENAS quando "matchScore" >= 60 (compatibilidade sólida e séria para envio institucional).`,
    `4. Escreve "matchReason" em 1–2 frases objetivas em português explicando o motivo técnico da compatibilidade (ou incompatibilidade).`,
    `5. Escreve "coverLetter" em português formal (2–3 frases curtas) como carta de apresentação institucional da Plataforma Vagas de emprego / IA Keila encaminhando o CV de ${c.fullName} à empresa empregadora.`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction:
      'És a Keila, a IA de intermediação oficial de currículos da plataforma Vagas de emprego (Angola e Diáspora). Avalias rigorosamente compatibilidade entre candidatos reais e vagas de empresas, redigindo cartas de apresentação institucionais sem fabricar qualificações. Responde apenas em JSON estrito.',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: KEILA_CV_MATCH_SCHEMA,
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('A IA Keila não devolveu avaliação de compatibilidade de currículos.');
  }

  let parsed: { matches?: Array<Partial<KeilaCandidateMatchDecision>> };
  try {
    parsed = JSON.parse(extractJsonBlock(rawText));
  } catch {
    throw new Error('Resposta estruturada inválida da IA Keila ao avaliar currículos.');
  }

  const validIds = new Set(input.vacancies.map((v) => v.id));
  const rawMatches = Array.isArray(parsed.matches) ? parsed.matches : [];

  return rawMatches
    .filter((m) => typeof m.opportunityId === 'number' && validIds.has(m.opportunityId))
    .map((m) => {
      const score = Math.max(0, Math.min(100, Math.round(Number(m.matchScore ?? 0))));
      return {
        opportunityId: Number(m.opportunityId),
        matchScore: score,
        shouldDispatch: Boolean(m.shouldDispatch) && score >= 60,
        matchReason: String(
          m.matchReason || 'Perfil avaliado pela IA Keila com base nas competências declaradas.',
        ).slice(0, 420),
        coverLetter: String(
          m.coverLetter ||
            `A Plataforma Vagas de emprego, por intermédio da IA Keila, encaminha oficialmente o perfil profissional e CV de ${c.fullName} para análise da equipa de recrutamento.`,
        ).slice(0, 1200),
      };
    });
}

export interface KeilaJobSuggestionInput {
  candidate: {
    fullName: string;
    desiredRole: string;
    categoryName: string;
    professionalSummary: string;
    yearsExperience: number;
    skills: string;
    languages: string;
    availability: string;
    workRegionPreference: string;
    province: string;
    municipality: string;
  };
  vacancies: Array<{
    id: number;
    companyName: string;
    sector: string;
    roleOrServiceNeed: string;
    categorySlug: string;
    region: string;
    locationLabel: string;
    workMode: string;
    estimatedCompensation: string;
    summary: string;
  }>;
}

export interface KeilaJobSuggestionDecision {
  opportunityId: number;
  matchScore: number;
  shouldNotify: boolean;
  keilaTitle: string;
  keilaMessage: string;
  matchHighlights: string;
}

const KEILA_JOB_SUGGESTIONS_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          opportunityId: { type: 'integer' },
          matchScore: { type: 'integer' },
          shouldNotify: { type: 'boolean' },
          keilaTitle: { type: 'string' },
          keilaMessage: { type: 'string' },
          matchHighlights: { type: 'string' },
        },
        required: [
          'opportunityId',
          'matchScore',
          'shouldNotify',
          'keilaTitle',
          'keilaMessage',
          'matchHighlights',
        ],
      },
    },
  },
  required: ['suggestions'],
};

/**
 * IA Keila: automatically evaluates active job vacancies against a candidate's
 * professional profile and writes tailored Portuguese vacancy-suggestion alerts.
 */
export async function generateKeilaJobSuggestionsWithAi(
  input: KeilaJobSuggestionInput,
): Promise<KeilaJobSuggestionDecision[]> {
  if (input.vacancies.length === 0) return [];

  const ai = getAiClient();
  const c = input.candidate;

  const vacanciesText = input.vacancies
    .map(
      (v) =>
        `- ID ${v.id} | Empresa: ${v.companyName} (${v.sector}) | Vaga: ${v.roleOrServiceNeed} | Categoria: ${v.categorySlug} | Modalidade: ${v.workMode} | Local: ${v.locationLabel} (${v.region}) | Remuneração: ${v.estimatedCompensation} | Resumo: ${v.summary}`,
    )
    .join('\n');

  const prompt = [
    `És a Keila, a Inteligência Artificial oficial da plataforma Vagas de emprego responsável por notificar automaticamente candidatos sobre vagas compatíveis com o seu perfil.`,
    ``,
    `PERFIL DO CANDIDATO:`,
    `- Nome: ${c.fullName}`,
    `- Cargo pretendido: ${c.desiredRole}`,
    `- Especialidade: ${c.categoryName}`,
    `- Experiência: ${c.yearsExperience} ano(s)`,
    `- Localização: ${c.municipality}, ${c.province}`,
    `- Preferência geográfica: ${c.workRegionPreference}`,
    `- Disponibilidade: ${c.availability}`,
    `- Competências: ${c.skills}`,
    `- Idiomas: ${c.languages}`,
    `- Resumo: ${c.professionalSummary}`,
    ``,
    `VAGAS ATIVAS PARA ANÁLISE:`,
    vacanciesText,
    ``,
    `INSTRUÇÕES:`,
    `1. Avalia cada vaga listada usando exatamente o seu "opportunityId" numérico.`,
    `2. Calcula "matchScore" de 0 a 100 conforme aderência real entre cargo, competências, experiência, modalidade e região.`,
    `3. Marca "shouldNotify": true APENAS para vagas realmente compatíveis ("matchScore" >= 55).`,
    `4. Escreve "keilaTitle" curto e claro em português (ex: "Nova vaga compatível em Engenharia na Empresa X").`,
    `5. Escreve "keilaMessage" em 2 frases diretas em português assinadas por ti (Keila), dirigidas a ${c.fullName}, explicando porque esta vaga combina com o seu perfil e lembrando que pode confirmar interesse para priorizar o envio oficial do CV.`,
    `6. Escreve "matchHighlights" em até 120 caracteres com 2–3 pontos objetivos de compatibilidade separados por " · " (ex: "Competências alinhadas · Regime híbrido · Luanda").`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction:
      'És a Keila, a IA de notificações de vagas compatíveis da plataforma Vagas de emprego (Angola e Diáspora). Comunicas em português claro, executivo e sem exageros, avaliando rigorosamente a compatibilidade entre candidatos e vagas reais. Responde apenas em JSON estrito.',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: KEILA_JOB_SUGGESTIONS_SCHEMA,
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('A IA Keila não devolveu sugestões de vagas compatíveis.');
  }

  let parsed: { suggestions?: Array<Partial<KeilaJobSuggestionDecision>> };
  try {
    parsed = JSON.parse(extractJsonBlock(rawText));
  } catch {
    throw new Error('Resposta estruturada inválida da IA Keila ao gerar notificações de vagas.');
  }

  const validIds = new Set(input.vacancies.map((v) => v.id));
  const list = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];

  return list
    .filter((s) => typeof s.opportunityId === 'number' && validIds.has(s.opportunityId))
    .map((s) => {
      const score = Math.max(0, Math.min(100, Math.round(Number(s.matchScore ?? 0))));
      return {
        opportunityId: Number(s.opportunityId),
        matchScore: score,
        shouldNotify: Boolean(s.shouldNotify) && score >= 55,
        keilaTitle: String(s.keilaTitle || 'Nova vaga compatível identificada pela IA Keila').slice(
          0,
          140,
        ),
        keilaMessage: String(
          s.keilaMessage ||
            `Olá ${c.fullName}, sou a Keila: identifiquei uma vaga compatível com o seu perfil profissional na plataforma Vagas de emprego.`,
        ).slice(0, 600),
        matchHighlights: String(
          s.matchHighlights || 'Perfil técnico compatível · Vaga verificada',
        ).slice(0, 220),
      };
    });
}


