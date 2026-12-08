import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { candidateProfiles, users } from './schema.ts';

export type UserRole = 'candidate' | 'recruiter' | 'admin';

export async function getOrCreateUser(uid: string, email: string, name?: string, avatarUrl?: string) {
  try {
    const safeName = name && name.trim().length > 0 ? name.trim() : email.split('@')[0] || 'PlaceIQ User';
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        name: safeName,
        role: 'candidate',
        avatarUrl: avatarUrl || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    const user = result[0];

    // Ensure candidate profile exists when role is candidate
    if (user.role === 'candidate') {
      await db
        .insert(candidateProfiles)
        .values({
          userId: user.id,
          fullName: user.name,
          email: user.email,
          skills: [],
          education: [],
          experience: [],
          projects: [],
          certifications: [],
        })
        .onConflictDoNothing({ target: candidateProfiles.userId });
    }

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('Failed to look up user.', { cause: error });
  }
}
