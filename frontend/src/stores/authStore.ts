import { forgetPushOnLogout } from '../lib/push';
import { create } from 'zustand';
import api from '../services/api';
import { User } from '../types';
import { useLang } from './langStore';

export type LoginOutcome = { mfaRequired: false } | { mfaRequired: true; mfaToken: string };

interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  /* Avec la double authentification, le mot de passe seul ne connecte pas:
     le serveur rend un jeton d'étape, et la page demande le code. */
  login: (email: string, password: string) => Promise<LoginOutcome>;
  completeMfa: (mfaToken: string, code: string) => Promise<{ recoveryCodesLeft?: number }>;
  /** Une session obtenue ailleurs (invitation acceptée avec un compte neuf). */
  setSession: (token: string, user: User) => void;
  /* Renvoie si l'email de confirmation est réellement parti. L'échec d'envoi
     était avalé côté serveur, et l'inscrit attendait un message qui ne
     viendrait jamais: l'écran d'activation doit pouvoir le dire. */
  register: (email: string, password: string, name: string) => Promise<{ confirmationEmailSent: boolean }>;
  googleLogin: (token: string, type?: 'credential' | 'token' | 'code') => Promise<LoginOutcome>;
  logout: () => void;
  checkAuth: () => Promise<void>;
}

/**
 * Auth POST resilient to Render/Neon cold starts: the first request after the
 * backend slept can exceed the default 20s timeout. Retry only when no usable
 * response arrived (timeout, network error, 502-504 from the platform) —
 * these auth endpoints are idempotent so a replay is safe.
 */
async function postAuthWithWakeRetry(url: string, body: unknown) {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await api.post(url, body, { timeout: 35000 });
    } catch (err) {
      const e = err as { code?: string; response?: { status?: number } };
      const status = e.response?.status;
      const retriable = !e.response || e.code === 'ECONNABORTED' || (status !== undefined && status >= 502 && status <= 504);
      lastErr = err;
      if (!retriable || attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
    }
  }
  throw lastErr;
}

/* Un changement de mot de passe coupe TOUTES les sessions, celle-ci
   comprise, et le serveur rend alors un jeton neuf (`sessionToken`) pour la
   session qui a fait le geste. Repris ici, pour toute page qui change le mot
   de passe, sans que chacune ait à le savoir. */
api.interceptors?.response.use((response) => {
  const fresh = (response?.data as { sessionToken?: unknown } | undefined)?.sessionToken;
  if (typeof fresh === 'string' && fresh.length > 20) {
    localStorage.setItem('token', fresh);
    useAuthStore.setState({ token: fresh });
  }
  return response;
});

/* La langue choisie dans Compte est enregistrée sur la PERSONNE
   (`User.language`): elle suit l'utilisateur d'un navigateur à l'autre. Une
   fiche sans langue ne change rien, le choix local reste. */
export function adoptUserLanguage(user: unknown): void {
  const raw = (user as { language?: unknown } | null | undefined)?.language;
  if ((raw === 'fr' || raw === 'nl' || raw === 'en') && useLang.getState().lang !== raw) useLang.getState().setLang(raw);
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: localStorage.getItem('token'),
  isLoading: true,

  login: async (email: string, password: string) => {
    const { data } = await postAuthWithWakeRetry('/auth/login', { email, password });
    if (data?.mfaRequired && typeof data.mfaToken === 'string') return { mfaRequired: true, mfaToken: data.mfaToken };
    localStorage.setItem('token', data.token);
    adoptUserLanguage(data.user);
    set({ user: data.user, token: data.token, isLoading: false });
    return { mfaRequired: false };
  },

  completeMfa: async (mfaToken: string, code: string) => {
    const { data } = await api.post('/auth/login/mfa', { mfaToken, code });
    localStorage.setItem('token', data.token);
    adoptUserLanguage(data.user);
    set({ user: data.user, token: data.token, isLoading: false });
    return { recoveryCodesLeft: typeof data.recoveryCodesLeft === 'number' ? data.recoveryCodesLeft : undefined };
  },

  setSession: (token: string, user: User) => {
    localStorage.setItem('token', token);
    adoptUserLanguage(user);
    set({ user, token, isLoading: false });
  },

  register: async (email: string, password: string, name: string) => {
    /* La langue du site part avec l'inscription: elle devient celle de
       l'agent du client, modifiable ensuite dans Paramètres. */
    const { data } = await api.post('/auth/register', { email, password, name, language: useLang.getState().lang });
    localStorage.setItem('token', data.token);
    set({ user: data.user, token: data.token, isLoading: false });
    // `!== false` et non `=== true`: un backend antérieur au champ ne doit pas
    // faire croire à une panne d'envoi.
    return { confirmationEmailSent: data.confirmationEmailSent !== false };
  },

  googleLogin: async (token: string, type: 'credential' | 'token' | 'code' = 'credential') => {
    /* `code` est le flux que Google demande: le navigateur ne reçoit qu'un code
       à usage unique, échangé côté serveur avec le secret client. Le flux
       implicite, qui remettait un jeton d'accès utilisable directement au
       navigateur, est ce que la console signalait comme vulnérable à
       l'usurpation. Les deux autres formes restent acceptées par l'API le temps
       que les deux déploiements se rejoignent. */
    const body = {
      language: useLang.getState().lang,
      ...(type === 'code'
        ? { code: token }
        : type === 'token' ? { access_token: token } : { credential: token }),
    };
    const { data } = await postAuthWithWakeRetry('/auth/google', body);
    if (data?.mfaRequired && typeof data.mfaToken === 'string') return { mfaRequired: true, mfaToken: data.mfaToken };
    localStorage.setItem('token', data.token);
    adoptUserLanguage(data.user);
    set({ user: data.user, token: data.token, isLoading: false });
    return { mfaRequired: false };
  },

  logout: () => {
    void forgetPushOnLogout();
    localStorage.removeItem('token');
    set({ user: null, token: null });
  },

  checkAuth: async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      set({ isLoading: false });
      return;
    }
    try {
      const { data } = await api.get('/auth/me', { timeout: 35000 });

      // Validate response is a real user object (not HTML from ngrok interstitial)
      if (!data || typeof data !== 'object' || !data.id || !data.email) {
        throw new Error('Invalid auth response');
      }

      // Save fresh JWT if returned (auto-corrects stale role in token)
      if (data.token) {
        localStorage.setItem('token', data.token);
      }
      adoptUserLanguage(data);
      set({ user: data, token: data.token || token, isLoading: false });
    } catch (err) {
      /* SEUL UN REFUS DU SERVEUR DÉCONNECTE.
         Ce `catch` jetait la session sur n'importe quelle erreur, délai de
         réponse compris. Or ce fichier sait déjà qu'un premier appel après
         le réveil de Render dépasse le délai par défaut — c'est la raison
         d'être de `postAuthWithWakeRetry` juste au-dessus. Un démarrage à
         froid déconnectait donc un utilisateur parfaitement authentifié,
         qui retrouvait l'écran de connexion sans avoir rien fait.
         Un 401 ou un 403 est un vrai refus: le jeton part. Une panne de
         réseau, un 502 de la plateforme, un délai dépassé ou une page
         d'interstitiel ne disent RIEN du jeton: on le garde, et l'appel
         suivant tranchera. */
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 401 || status === 403) {
        localStorage.removeItem('token');
        set({ user: null, token: null, isLoading: false });
        return;
      }
      set({ isLoading: false });
    }
  },
}));
