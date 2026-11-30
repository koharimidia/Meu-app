import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { AuthUser } from '../types';

// Chaves do antigo login "local" (inseguro). Removidas na primeira carga.
const LEGACY_KEYS = ['kohari_auth_user', 'kohari_local_users'];

function clearLegacyAuth() {
  try {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function toAuthUser(user: User): AuthUser {
  const meta = user.user_metadata || {};
  const isGoogle = user.app_metadata?.provider === 'google';
  return {
    id: user.id,
    email: user.email || '',
    name: meta.name || meta.full_name || user.email?.split('@')[0] || 'Usuário',
    avatar: meta.avatar_url || meta.picture,
    role: 'Administrador',
    provider: isGoogle ? 'google' : 'supabase',
  };
}

function translateAuthError(message?: string): string {
  const m = (message || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar (verifique sua caixa de entrada).';
  if (m.includes('provider is not enabled') || m.includes('unsupported provider'))
    return 'Login com Google ainda não está ativado no Supabase.';
  if (m.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Sem conexão com o servidor. Verifique sua internet.';
  return message || 'Não foi possível autenticar.';
}

/**
 * Usuário autenticado de verdade (sessão do Supabase). Sem sessão válida, retorna null.
 */
export async function getActiveUser(): Promise<AuthUser | null> {
  clearLegacyAuth();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) return null;
  return toAuthUser(data.session.user);
}

export async function signInUser(
  email: string,
  password: string
): Promise<{ user: AuthUser | null; error?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return { user: null, error: 'Por favor, informe seu e-mail e senha.' };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (error || !data.user) {
      return { user: null, error: translateAuthError(error?.message) };
    }
    return { user: toAuthUser(data.user) };
  } catch (err: any) {
    return { user: null, error: translateAuthError(err?.message) };
  }
}

/**
 * Login com Google via Supabase OAuth (redireciona para o Google e volta ao app).
 * Requer o provedor Google ativado em Supabase → Authentication → Providers.
 */
export async function signInWithGoogle(): Promise<{ error?: string }> {
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) return { error: translateAuthError(error.message) };
    return {};
  } catch (err: any) {
    return { error: translateAuthError(err?.message) };
  }
}

export async function sendPasswordReset(email: string): Promise<{ error?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return { error: 'Digite seu e-mail para receber o link de redefinição.' };
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
    redirectTo: window.location.origin,
  });
  if (error) return { error: translateAuthError(error.message) };
  return {};
}

export async function updatePassword(newPassword: string): Promise<{ error?: string }> {
  if (newPassword.length < 8) return { error: 'A nova senha precisa ter pelo menos 8 caracteres.' };
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: translateAuthError(error.message) };
  return {};
}

/** Token JWT da sessão atual, para chamar as rotas /api protegidas. */
export async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function signOutUser(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.warn('Supabase signOut error:', err);
  }
  clearLegacyAuth();
}
