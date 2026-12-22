// KA-Farm : envoi réel d'une vente vers Firestore (sales/{saleId}).
// Succès uniquement si le SERVEUR contient la vente avec les mêmes données.

import { app } from "../firebase/firebase.js";
import { getFirestore, doc, setDoc, getDocFromServer } from "firebase/firestore";

const db = getFirestore(app);
const COLLECTION = "sales";
const DELAI_MAX_MS = 15000;
const CHAMPS_TEXTE = ["vendeurUid", "produit", "paiement"];
const CHAMPS_NOMBRE = ["quantite", "prixVendu", "total"];

// Sans réseau, setDoc attend indéfiniment : on limite l'attente.
function avecDelai(promesse) {
  let minuteur;
  const delai = new Promise((_, rejeter) => {
    minuteur = setTimeout(() => {
      const erreur = new Error("le serveur ne répond pas");
      erreur.code = "delai-depasse";
      rejeter(erreur);
    }, DELAI_MAX_MS);
  });
  return Promise.race([promesse, delai]).finally(() => clearTimeout(minuteur));
}

function lireSaleId(vente) {
  const id = vente?.saleId || vente?.idempotencyKey;
  if (typeof id !== "string") return null;
  const propre = id.trim();
  // Un "/" changerait le chemin du document.
  return propre && !propre.includes("/") ? propre : null;
}

function venteInvalide(vente) {
  if (!lireSaleId(vente)) return "saleId manquant ou invalide";
  for (const champ of CHAMPS_TEXTE) {
    if (typeof vente[champ] !== "string" || !vente[champ].trim()) {
      return `${champ} manquant`;
    }
  }
  for (const champ of CHAMPS_NOMBRE) {
    if (!Number.isFinite(vente[champ]) || vente[champ] <= 0) {
      return `${champ} invalide`;
    }
  }
  return null;
}

async function verifierSurServeur(saleId, vente) {
  try {
    // getDocFromServer : jamais de réponse tirée du cache local.
    const instantane = await avecDelai(getDocFromServer(doc(db, COLLECTION, saleId)));
    if (!instantane.exists()) {
      return { conforme: false, motif: "vente absente du serveur" };
    }
    const serveur = instantane.data();
    const different = [...CHAMPS_TEXTE, ...CHAMPS_NOMBRE].find(
      (champ) => serveur[champ] !== vente[champ]
    );
    return different
      ? { conforme: false, motif: `champ différent : ${different}` }
      : { conforme: true, motif: "" };
  } catch (erreur) {
    return { conforme: false, motif: `relecture impossible (${erreur?.code || "inconnue"})` };
  }
}

export async function envoyerVente(vente) {
  const saleId = lireSaleId(vente);
  const echec = (code, message, motifServeur) => ({
    success: false,
    saleId,
    erreur: { code, message, motifServeur },
  });

  const invalide = venteInvalide(vente);
  if (invalide) return echec("vente-invalide", invalide);

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return echec("hors-ligne", "pas de réseau, vente à renvoyer");
  }

  let erreurEcriture = null;
  try {
    await avecDelai(setDoc(doc(db, COLLECTION, saleId), vente));
  } catch (erreur) {
    erreurEcriture = erreur;
  }

  // Qu'elle soit acceptée ou refusée, on vérifie sur le serveur.
  const controle = await verifierSurServeur(saleId, vente);
  if (controle.conforme) {
    return { success: true, saleId, dejaEnregistree: erreurEcriture !== null };
  }

  return echec(
    erreurEcriture?.code || "confirmation-impossible",
    erreurEcriture?.message || "écriture non confirmée",
    controle.motif
  );
}

export default envoyerVente;