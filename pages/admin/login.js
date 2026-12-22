import { Auth } from "/js/auth.js";
import { auth } from "/js/firebase/firebase.js";

const form = document.getElementById("login-form");
const errorDiv = document.getElementById("error-message");

function afficherErreur(message) {
  errorDiv.textContent = message;
  errorDiv.classList.remove("hidden");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  errorDiv.classList.add("hidden");

  try {
    const success = await Auth.login(email, password);

    if (!success) {
      afficherErreur("Email ou mot de passe incorrect.");
      return;
    }

    // Le rôle vient du compte Firebase, pas de l'adresse email.
    const jeton = await auth.currentUser.getIdTokenResult(true);
    const { role, enterpriseId } = jeton.claims;
    const estAdmin = role === "admin" || role === "super_admin";

    if (!estAdmin || enterpriseId !== "ka_farm") {
      await Auth.logout();
      afficherErreur("Accès refusé. Vous n'êtes pas administrateur.");
      return;
    }

    window.location.href = "/pages/admin/dashboard.html";
  } catch (error) {
    afficherErreur("Erreur de connexion. Veuillez réessayer.");
    console.error("Login error:", error);
  }
});