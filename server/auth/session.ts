import type { SupabaseClient, User } from '@supabase/supabase-js';

export interface ValidatedCallerSession {
  userId: string;
  email: string | null;
  emailVerified: boolean;
  role: 'authenticated';
  user: User;
}

export class AuthorizationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = 'AuthorizationError';
    this.statusCode = statusCode;
  }
}

function isAuthoritativeEmailVerified(user: User): boolean {
  if (!user.email || !user.email.trim()) {
    return false;
  }
  const emailConfirmed =
    typeof user.email_confirmed_at === 'string' && !Number.isNaN(Date.parse(user.email_confirmed_at));
  const confirmed =
    typeof user.confirmed_at === 'string' && !Number.isNaN(Date.parse(user.confirmed_at));
  return emailConfirmed || confirmed;
}

/**
 * Validates the caller using Supabase Auth getUser() (server-verified JWT)
 * rather than trusting client-provided session headers or user IDs.
 */
export async function requireAuthenticatedCaller(
  client: SupabaseClient | null,
): Promise<ValidatedCallerSession> {
  if (!client) {
    throw new AuthorizationError(
      'Supabase client is not configured.',
      503,
    );
  }

  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new AuthorizationError('Authentication required.', 401);
  }

  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    emailVerified: isAuthoritativeEmailVerified(data.user),
    role: 'authenticated',
    user: data.user,
  };
}

/**
 * Safely returns the verified Supabase User if signed in, or null if guest/expired.
 */
export async function getOptionalAuthenticatedUser(
  client: SupabaseClient | null,
): Promise<User | null> {
  if (!client) {
    return null;
  }
  try {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      return null;
    }
    return data.user;
  } catch {
    return null;
  }
}

export function assertResourceOwnership(resourceOwnerId: string, callerUserId: string): void {
  if (!resourceOwnerId || resourceOwnerId !== callerUserId) {
    throw new AuthorizationError('Access denied: caller does not own this resource.', 403);
  }
}
