// KA Farm - Authentication Controller (Firebase Auth - Portail Familial Privé)
// ------------------------------------------------------------------
// Inscription publique désactivée. Les comptes sont créés manuellement
// côté Firebase (Admin SDK) avec la collection `membres_famille/{uid}`
// et les Custom Claims { role, enterpriseId: "ka_farm" }.
// ------------------------------------------------------------------

import { auth } from "./firebase/firebase.js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  getIdToken,
} from "firebase/auth";
import { KAStorage } from "./storage.js";
import { USER_ROLES, isValidUserRole } from "./constants/roles.js";
import { logger } from "./modules/logger.js";
import { ErrorHandler } from "./modules/error-handler.js";

export const TOKEN_KEY = "kafarm_token";
const LEGACY_TOKEN_KEY = "ka_farm_token";
const DEFAULT_ENTERPRISE_ID = "ka_farm";
const DEFAULT_ENTERPRISE_NAME = "KA Farm";
const DEFAULT_ENTERPRISE_CODE = "KA-FARM";

function getToken() {
  try {
    return (
      localStorage.getItem(TOKEN_KEY) ||
      localStorage.getItem(LEGACY_TOKEN_KEY) ||
      null
    );
  } catch {
    return null;
  }
}

function setToken(token) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    /* localStorage indisponible : silencieux */
  }
}

function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    /* silencieux */
  }
}

const FIREBASE_AUTH_ERROR_MESSAGES = {
  "auth/invalid-credential": "Email ou mot de passe incorrect.",
  "auth/user-not-found": "Aucun compte associé à cette adresse email.",
  "auth/wrong-password": "Mot de passe incorrect.",
  "auth/invalid-email": "Adresse email invalide.",
  "auth/user-disabled": "Ce compte a été désactivé.",
  "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard.",
  "auth/operation-not-allowed": "Cette opération n'est pas autorisée.",
  "auth/network-request-failed": "Erreur réseau. Vérifiez votre connexion.",
  "auth/internal-error": "Erreur interne. Veuillez réessayer.",
};

function getFriendlyAuthError(error) {
  const code = (error && error.code) || "";
  return (
    FIREBASE_AUTH_ERROR_MESSAGES[code] ||
    "Erreur lors de l'opération. Veuillez réessayer."
  );
}

const AUTH_API = "/pages/shared/dashboard.html";
const LOGOUT_URL = "/index.html";

function profileFromFirebaseUser(firebaseUser, extra = {}) {
  const email = (firebaseUser && firebaseUser.email) || "";
  const nameGuess = email.split("@")[0] || "Utilisateur";
  const role = isValidUserRole(extra.role) ? extra.role : USER_ROLES.TERRAIN;
  return {
    uid: (firebaseUser && firebaseUser.uid) || "",
    userId: (firebaseUser && firebaseUser.uid) || "",
    email,
    name: extra.name || (firebaseUser && firebaseUser.displayName) || nameGuess,
    role,
    enterpriseId: DEFAULT_ENTERPRISE_ID,
    enterpriseName: DEFAULT_ENTERPRISE_NAME,
    enterpriseCode: DEFAULT_ENTERPRISE_CODE,
    firebase: true,
  };
}

async function fetchServerProfile(firebaseUser, token) {
  const response = await fetch("/api/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  const payload = await response.json();
  const u = payload && payload.user;
  if (!u) return null;
  return profileFromFirebaseUser(firebaseUser, {
    name: u.name,
    role: u.role,
  });
}

async function hydrateProfile(firebaseUser, token) {
  try {
    const server = await fetchServerProfile(firebaseUser, token);
    if (server) return server;
  } catch (err) {
    logger.warn("hydrateProfile: fallback local", {
      error: (err && err.message) || "",
    });
  }

  const cached = KAStorage.getCurrentUser();
  if (cached && cached.uid && cached.uid === firebaseUser.uid) {
    return profileFromFirebaseUser(firebaseUser, {
      name: cached.name,
      role: cached.role,
    });
  }

  return profileFromFirebaseUser(firebaseUser);
}

export const Auth = {
  async login(email, password) {
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = credential.user;
      const token = await getIdToken(firebaseUser, true);
      setToken(token);

      const profile = await hydrateProfile(firebaseUser, token);
      KAStorage.setCurrentUser(profile, true);

      logger.info("User logged in via Firebase", {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
      });
      ErrorHandler.showToast(`Bienvenue, ${profile.name} !`, "success");
      window.location.assign(AUTH_API);
      return true;
    } catch (error) {
      logger.warn("Login failed", {
        error: (error && (error.code || error.message)) || "",
      });
      ErrorHandler.showToast(getFriendlyAuthError(error), "error");
      return false;
    }
  },

  async signup() {
    ErrorHandler.showToast(
      "Inscription fermée : l'accès est réservé aux membres de la famille KA-Farm.",
      "error"
    );
    return false;
  },

  async logout() {
    try {
      await signOut(auth);
    } catch (error) {
      logger.warn("Logout error", { error: (error && error.message) || "" });
    }
    clearToken();
    KAStorage.setCurrentUser(null);
    ErrorHandler.showToast("Vous avez été déconnecté.", "success");
    window.location.assign(LOGOUT_URL);
  },

  async getFirebaseToken(refresh = false) {
    if (auth.currentUser) {
      return getIdToken(auth.currentUser, refresh);
    }
    return getToken();
  },

  getToken,
};

let authStateBound = false;
if (typeof window !== "undefined" && !authStateBound) {
  authStateBound = true;
  onAuthStateChanged(auth, async (firebaseUser) => {
    try {
      if (firebaseUser) {
        const token = await getIdToken(firebaseUser, false);
        setToken(token);
        const local = KAStorage.getCurrentUser();
        if (!local || (local.uid && local.uid !== firebaseUser.uid)) {
          const profile = await hydrateProfile(firebaseUser, token);
          KAStorage.setCurrentUser(profile, true);
        }
      } else {
        clearToken();
        KAStorage.setCurrentUser(null);
      }
    } catch (err) {
      logger.warn("onAuthStateChanged handler error", {
        error: (err && err.message) || "",
      });
    }
  });
}

if (typeof window !== "undefined") {
  window.Auth = Auth;
}
