import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { auditLogs, members, users } from '../db/schema.ts';
import type { AppUser, UserRole } from '../types/sikp.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUser;
  requestId?: string;
}

export async function getOrCreateAppUser(
  uid: string,
  email: string,
  displayName?: string,
  emailVerified = false,
): Promise<AppUser> {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    let userRow = existing[0];

    if (!userRow && email && emailVerified) {
      const normalizedEmail = email.trim().toLowerCase();
      const byEmail = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .limit(1);
      if (byEmail[0] && byEmail[0].uid.startsWith('manual:')) {
        const claimed = await db
          .update(users)
          .set({
            uid,
            email,
            fullName: byEmail[0].fullName || (displayName || email.split('@')[0] || 'Pengguna').slice(0, 120),
            updatedAt: new Date(),
          })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        userRow = claimed[0];
      }
    }

    if (!userRow) {
      // Check if this is the very first user in the database -> assign ADMIN
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users);
      const isInitialAdmin =
        count === 0 || email.toLowerCase() === 'beresjempol.7@gmail.com';
      const initialRole: UserRole = isInitialAdmin ? 'ADMIN' : 'MEMBER';
      const safeName = (displayName || email.split('@')[0] || 'Pengguna').slice(0, 120);

      const inserted = await db
        .insert(users)
        .values({
          uid,
          email,
          fullName: safeName,
          role: initialRole,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, updatedAt: new Date() },
        })
        .returning();
      userRow = inserted[0];
    } else if (userRow.email !== email) {
      const updated = await db
        .update(users)
        .set({ email, updatedAt: new Date() })
        .where(eq(users.id, userRow.id))
        .returning();
      userRow = updated[0];
    }

    const linkedMember = await db
      .select({ id: members.id, memberCode: members.memberCode })
      .from(members)
      .where(eq(members.userId, userRow.id))
      .limit(1);

    return {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      fullName: userRow.fullName,
      role: userRow.role as UserRole,
      isActive: userRow.isActive,
      memberId: linkedMember[0]?.id ?? null,
      memberCode: linkedMember[0]?.memberCode ?? null,
    };
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Gagal memproses akun pengguna. Silakan coba lagi.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.',
        details: [],
      },
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Token autentikasi kosong.',
        details: [],
      },
    });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const appUser = await getOrCreateAppUser(
      decoded.uid,
      decoded.email ?? '',
      typeof decoded.name === 'string' ? decoded.name : undefined,
      decoded.email_verified === true,
    );
    if (!appUser.isActive) {
      res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_DISABLED',
          message: 'Akun Anda sedang dinonaktifkan oleh Admin.',
          details: [],
        },
      });
      return;
    }
    req.appUser = appUser;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Token autentikasi tidak valid atau telah kedaluwarsa.',
        details: [],
      },
    });
  }
};

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Autentikasi diperlukan.',
          details: [],
        },
      });
      return;
    }
    if (!allowedRoles.includes(req.appUser.role)) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Anda tidak memiliki hak akses untuk fitur ini.',
          details: [],
        },
      });
      return;
    }
    next();
  };
}

export async function recordAuditLog(params: {
  actorUserId: number | null;
  action: string;
  entityType: string;
  entityId: string | number;
  summary: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  ipAddress?: string | null;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      summary: params.summary,
      beforeJson: params.beforeJson ?? null,
      afterJson: params.afterJson ?? null,
      ipAddress: params.ipAddress ?? null,
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
  }
}
