import fs from 'fs';
import path from 'path';

function resolveFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  if (process.env.VITE_FIREBASE_PROJECT_ID) return process.env.VITE_FIREBASE_PROJECT_ID;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed?.projectId) return parsed.projectId;
    }
  } catch {
    // Ignore read/parse errors and fall back
  }
  return 'noted-audio-9lvvl';
}

async function ensureFirebaseAdmin() {
  const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/auth'),
  ]);
  if (!getApps().length) {
    initializeApp({
      projectId: resolveFirebaseProjectId(),
    });
  }
  return getAuth();
}

export const adminAuth = {
  verifyIdToken: async (token: string) => (await ensureFirebaseAdmin()).verifyIdToken(token),
};
