// KA Farm - Module Ventes (Bons de livraison Bana-Bana & ventes marchés)
// Stockage local sous la clé "ka_farm_ventes" + synchronisation Firebase via ventes-sync.js
import { KAStorage } from "../storage.js";
import { SaleSchema, validateData } from "./validators.js";
import { ErrorHandler } from "./error-handler.js";

export const VentesModule = {
  // Récupère toutes les ventes
  getVentes() {
    return KAStorage.getVentes();
  },

  // Sauvegarde la liste complète des ventes
  saveVentes(ventes) {
    KAStorage.saveVentes(ventes);
  },

  // Récupère une vente par son ID
  getVenteById(id) {
    return this.getVentes().find((v) => v.id === id);
  },

  // Ajoute une nouvelle vente (validation Zod + calculs automatiques)
  addVente(venteRaw) {
    try {
      const validation = validateData(SaleSchema, venteRaw);
      if (!validation.success) {
        ErrorHandler.log(
          new Error("Validation vente échouée: " + JSON.stringify(validation.errors)),
          "VentesModule.addVente"
        );
        return { success: false, errors: validation.errors };
      }

      const vente = validation.data;

      // Calculs automatiques
      const total = Math.round((vente.quantity_kg || 0) * (vente.unit_price_fcfa || 0));
      const deposit = Math.round(vente.deposit_fcfa || 0);
      const balance = Math.max(0, total - deposit);

      const nouvelleVente = {
        id: vente.id || `V-${Date.now()}`,
        enterprise_id: vente.enterprise_id || "ka_farm",
        harvest_id: vente.harvest_id || null,
        crop_name: vente.crop_name,
        market_destination: vente.market_destination,
        quantity_kg: Number(vente.quantity_kg),
        unit_price_fcfa: Number(vente.unit_price_fcfa),
        total_amount_fcfa: total,
        intermediary_name: vente.intermediary_name || "",
        intermediary_phone: vente.intermediary_phone || "",
        payment_status: vente.payment_status || "Non payé",
        deposit_fcfa: deposit,
        balance_fcfa: balance,
        sale_date: vente.sale_date,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const ventes = this.getVentes();
      ventes.unshift(nouvelleVente);
      this.saveVentes(ventes);

      ErrorHandler.showToast("Vente enregistrée avec succès !", "success");

      // Notifier les modules dépendants (dashboard, finances, etc.)
      window.dispatchEvent(
        new CustomEvent("ka_data_updated", { detail: { key: "ka_farm_ventes" } })
      );

      return { success: true, vente: nouvelleVente };
    } catch (err) {
      ErrorHandler.log(err, "VentesModule.addVente");
      return { success: false, error: err.message };
    }
  },

  // Met à jour une vente existante
  updateVente(id, venteRaw) {
    try {
      const validation = validateData(SaleSchema, venteRaw);
      if (!validation.success) {
        return { success: false, errors: validation.errors };
      }

      const vente = validation.data;
      const ventes = this.getVentes();
      const index = ventes.findIndex((v) => v.id === id);

      if (index === -1) {
        return { success: false, error: "Vente introuvable" };
      }

      const total = Math.round((vente.quantity_kg || 0) * (vente.unit_price_fcfa || 0));
      const deposit = Math.round(vente.deposit_fcfa || 0);
      const balance = Math.max(0, total - deposit);

      ventes[index] = {
        ...ventes[index],
        ...vente,
        id,
        total_amount_fcfa: total,
        deposit_fcfa: deposit,
        balance_fcfa: balance,
        updated_at: new Date().toISOString(),
      };

      this.saveVentes(ventes);

      ErrorHandler.showToast("Vente modifiée avec succès !", "success");
      window.dispatchEvent(
        new CustomEvent("ka_data_updated", { detail: { key: "ka_farm_ventes" } })
      );

      return { success: true, vente: ventes[index] };
    } catch (err) {
      ErrorHandler.log(err, "VentesModule.updateVente");
      return { success: false, error: err.message };
    }
  },

  // Supprime une vente
  deleteVente(id) {
    try {
      if (!window.confirm("Voulez-vous supprimer cette vente ?")) {
        return { success: false };
      }

      const ventes = this.getVentes().filter((v) => v.id !== id);
      this.saveVentes(ventes);

      ErrorHandler.showToast("Vente supprimée.", "info");
      window.dispatchEvent(
        new CustomEvent("ka_data_updated", { detail: { key: "ka_farm_ventes" } })
      );

      return { success: true };
    } catch (err) {
      ErrorHandler.log(err, "VentesModule.deleteVente");
      return { success: false, error: err.message };
    }
  },

  // Statistiques des ventes
  getVentesStats() {
    const ventes = this.getVentes();
    const totalCa = ventes.reduce((sum, v) => sum + (v.total_amount_fcfa || 0), 0);
    const totalEncaissé = ventes.reduce((sum, v) => sum + (v.deposit_fcfa || 0), 0);
    const totalDû = ventes.reduce((sum, v) => sum + (v.balance_fcfa || 0), 0);
    return {
      count: ventes.length,
      totalCa,
      totalEncaissé,
      totalDû,
    };
  },

  // Initialisation (appelée depuis la page HTML)
  init() {
    try {
      this.render();
      this.setupListeners();
    } catch (err) {
      ErrorHandler.log(err, "VentesModule.init");
    }
  },

  render() {
    // Méthode appelée par la page pour rafraîchir l'affichage
    if (typeof window.renderVentesTable === "function") {
      window.renderVentesTable();
    }
    if (typeof window.renderVentesStats === "function") {
      window.renderVentesStats();
    }
  },

  setupListeners() {
    const form = document.getElementById("form-vente");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const vente = {
          id: document.getElementById("form-vente-id").value || undefined,
          crop_name: document.getElementById("form-vente-crop").value,
          market_destination: document.getElementById("form-vente-market").value,
          quantity_kg: parseFloat(document.getElementById("form-vente-quantity").value) || 0,
          unit_price_fcfa: parseFloat(document.getElementById("form-vente-price").value) || 0,
          intermediary_name: document.getElementById("form-vente-intermediary").value,
          intermediary_phone: document.getElementById("form-vente-phone").value,
          payment_status: document.getElementById("form-vente-status").value,
          deposit_fcfa: parseFloat(document.getElementById("form-vente-deposit").value) || 0,
          sale_date: document.getElementById("form-vente-date").value,
        };

        const idInput = document.getElementById("form-vente-id");
        const result = idInput.value
          ? this.updateVente(idInput.value, vente)
          : this.addVente(vente);

        if (result.success) {
          form.reset();
          document.getElementById("form-vente-id").value = "";
          document.getElementById("form-vente-date").value = new Date().toISOString().split("T")[0];
          this.render();
        }
      });
    }
  },
};

// Expose globally for inline HTML handlers
window.VentesModule = VentesModule;
window.addVente = (vente) => VentesModule.addVente(vente);
window.updateVente = (id, vente) => VentesModule.updateVente(id, vente);
window.deleteVente = (id) => VentesModule.deleteVente(id);
window.getVentes = () => VentesModule.getVentes();
window.getVenteById = (id) => VentesModule.getVenteById(id);
window.getVentesStats = () => VentesModule.getVentesStats();