import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from './firebase-admin.ts';
import { db } from '../db/index.ts';
import { professionals, users } from '../db/schema.ts';

const OWNER_ADMIN_EMAIL = 'eniogomes9610@gmail.com';

export async function verifyBearerRequest(req: Request): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return null;
  }
  try {
    return await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return null;
  }
}

export interface AuthenticatedContext {
  token: DecodedIdToken;
  user: typeof users.$inferSelect;
  professional: typeof professionals.$inferSelect | null;
}

export function hasActivePlatformAccess(user: typeof users.$inferSelect): boolean {
  if (user.isBlocked) return false;
  if (user.role === 'admin') return true;
  if (!user.registrationCompleted || user.accessPlanStatus !== 'active') {
    return false;
  }
  if (user.accessPlanExpiresAt && new Date(user.accessPlanExpiresAt).getTime() <= Date.now()) {
    return false;
  }
  return true;
}

export async function requireAuthenticatedUser(
  req: Request,
): Promise<{ ctx: AuthenticatedContext | null; errorStatus?: number; errorMessage?: string }> {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return { ctx: null, errorStatus: 401, errorMessage: 'Sessão inválida ou em falta. Inicie sessão.' };
  }

  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name || email.split('@')[0] || 'Utilizador';
  const avatarUrl = decoded.picture ?? null;
  const isOwnerAdmin = email === OWNER_ADMIN_EMAIL;

  try {
    const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    let userRecord = existing[0];

    if (!userRecord) {
      const inserted = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email: email || `${decoded.uid}@oficio.local`,
          fullName: displayName,
          avatarUrl,
          role: isOwnerAdmin ? 'admin' : 'client',
          registrationCompleted: isOwnerAdmin,
          accessPlanTier: isOwnerAdmin ? 'admin_owner' : null,
          accessPlanStatus: isOwnerAdmin ? 'active' : 'pending_payment',
          accessPlanPaidAt: isOwnerAdmin ? new Date() : null,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: email || `${decoded.uid}@oficio.local`,
            avatarUrl,
          },
        })
        .returning();
      userRecord = inserted[0];
    } else if (
      isOwnerAdmin &&
      (userRecord.role !== 'admin' ||
        !userRecord.registrationCompleted ||
        userRecord.accessPlanStatus !== 'active')
    ) {
      const updated = await db
        .update(users)
        .set({
          role: 'admin',
          registrationCompleted: true,
          accessPlanTier: 'admin_owner',
          accessPlanStatus: 'active',
          accessPlanPaidAt: userRecord.accessPlanPaidAt ?? new Date(),
        })
        .where(eq(users.id, userRecord.id))
        .returning();
      userRecord = updated[0];
    }

    if (userRecord.isBlocked) {
      return {
        ctx: null,
        errorStatus: 403,
        errorMessage: `Conta suspensa: ${userRecord.blockReason || 'Contacte a administração.'}`,
      };
    }

    const proRows = await db
      .select()
      .from(professionals)
      .where(eq(professionals.userId, userRecord.id))
      .limit(1);

    return {
      ctx: {
        token: decoded,
        user: userRecord,
        professional: proRows[0] ?? null,
      },
    };
  } catch (error) {
    console.error('Database authentication sync failed:', error);
    return {
      ctx: null,
      errorStatus: 500,
      errorMessage: 'Erro ao validar a conta. Tente novamente.',
    };
  }
}

export async function requireActivePlatformMember(
  req: Request,
  options?: { allowCandidate?: boolean },
): Promise<{ ctx: AuthenticatedContext | null; errorStatus?: number; errorMessage?: string }> {
  const result = await requireAuthenticatedUser(req);
  if (!result.ctx) {
    return result;
  }
  if (!hasActivePlatformAccess(result.ctx.user)) {
    return {
      ctx: null,
      errorStatus: 402,
      errorMessage:
        'Acesso reservado a membros registados com plano ativo. Conclua o cadastro e o pagamento do seu plano de acesso.',
    };
  }
  if (!options?.allowCandidate && result.ctx.user.role === 'candidate') {
    return {
      ctx: null,
      errorStatus: 403,
      errorMessage:
        'A sua conta de Candidato a Vagas tem privilégio exclusivo para gerir o seu Perfil Profissional e CV. O envio às empresas é feito exclusivamente pela plataforma através da IA Keila.',
    };
  }
  return result;
}

export async function getOptionalAuthContext(
  req: Request,
): Promise<AuthenticatedContext | null> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const { ctx } = await requireAuthenticatedUser(req);
  return ctx;
}
