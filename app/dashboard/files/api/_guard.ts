import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export interface FileUserContext {
  uid: string;
  role: string;
  isAdmin: boolean;
  userRoot: string; // e.g. user/<uid>/
}

interface SessionUser { uid?: string; role?: string }

export async function getFileUser(): Promise<FileUserContext> {
  const session = await getServerSession(authOptions);
  const su = session?.user as unknown as SessionUser | undefined;
  const uid = su?.uid;
  const role = su?.role || 'user';
  if (!uid) throw new Error('unauthorized');
  const isAdmin = role === 'admin' || role === 'super' || role === 'root';
  const userRoot = `user/${uid}/`;
  return { uid, role, isAdmin, userRoot };
}

export function enforceWithin(key: string, base: string): boolean {
  return key.startsWith(base);
}
