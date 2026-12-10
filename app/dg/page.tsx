"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

type Cabine = {
  cabine_code: string;
  nom_cabine: string;
  nom_gerant?: string;
  prenom_gerant?: string;
  email_recuperation?: string;
  date_ouverture?: string;
  created_at?: string;
  trial_end?: string | null;
  statut?: string;
  abonnement_fin?: string | null;
  unites_restantes?: number;
  unites_totales?: number;
  a_achete?: boolean;
};

type OngletDG = "apercu" | "paiements" | "codes" | "cabines";

const PACKS_DEFAUT = [
  { unites: 50, prix: 5000 },
  { unites: 100, prix: 10000 },
  { unites: 150, prix: 15000 },
  { unites: 200, prix: 20000 },
  { unites: 300, prix: 30000 },
];
const NUMERO_DG = "0825888889";

const WRAP: any = {
  width: "100%",
  maxWidth: "min(920px, 100%)",
  margin: "0 auto",
  padding: "clamp(10px, 3vw, 18px)",
  paddingBottom: "calc(48px + env(safe-area-inset-bottom))",
  boxSizing: "border-box",
  color: "#0F172A",
};

const WRAP_LOGIN: any = {
  width: "100%",
  maxWidth: "min(400px, 100%)",
  margin: "clamp(24px, 10vh, 48px) auto",
  padding: "clamp(14px, 4vw, 20px)",
  textAlign: "center",
  boxSizing: "border-box",
};

export default function DG() {
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [unlock, setUnlock] = useState(false);

  const [onglet, setOnglet] = useState<OngletDG>("apercu");
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [cabines, setCabines] = useState<Cabine[]>([]);
  const [codes, setCodes] = useState<any[]>([]);
  const [depositsCount, setDepositsCount] = useState(0);
  const [filter, setFilter] = useState<"tous" | "essai" | "abonne" | "expire" | "suspendu">("tous");
  const [searchCabine, setSearchCabine] = useState("");

  // Création d'une boutique / cabine par le DG
  const [showCreateBoutique, setShowCreateBoutique] = useState(false);
  const [newNomGerant, setNewNomGerant] = useState("");
  const [newPrenomGerant, setNewPrenomGerant] = useState("");
  const [newNomEtab, setNewNomEtab] = useState("");
  const [newGmail, setNewGmail] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [selectedCabine, setSelectedCabine] = useState<Cabine | null>(null);
  const [cabineDeposits, setCabineDeposits] = useState<any[]>([]);
  const [cabineProblemes, setCabineProblemes] = useState<any[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [copied, setCopied] = useState("");
  const [paiements, setPaiements] = useState<any[]>([]);
  const [paiementsValides, setPaiementsValides] = useState<any[]>([]);
  const [msgDG, setMsgDG] = useState("");
  const [msgToutes, setMsgToutes] = useState("");

  const [packs, setPacks] = useState(PACKS_DEFAUT);
  const [couleurPrincipale, setCouleurPrincipale] = useState("#F97316");
  const [nomApp, setNomApp] = useState("Cabine Charge");
  const [showParametres, setShowParametres] = useState(false);

  const loadPaiements = useCallback(async () => {
    const [{ data: enAttente }, { data: approuves }] = await Promise.all([
      supabase.from("cabine_paiements").select("*").eq("statut", "en_attente").order("created_at", { ascending: false }),
      supabase.from("cabine_paiements").select("pack_prix, statut").eq("statut", "approuve"),
    ]);
    if (enAttente) setPaiements(enAttente);
    if (approuves) setPaiementsValides(approuves);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: c }, { data: co }, { count }, { data: cfg }] = await Promise.all([
        supabase.from("cabine_accounts").select("*").order("cabine_code", { ascending: true }),
        supabase.from("cabine_codes").select("*").order("created_at", { ascending: false }),
        supabase.from("cabine_deposits").select("*", { count: "exact", head: true }),
        supabase.from("cabine_config").select("*").eq("id", 1).single(),
      ]);
      if (c) setCabines(c);
      if (co) setCodes(co);
      setDepositsCount(count || 0);
      if (cfg) {
        if (Array.isArray(cfg.packs) && cfg.packs.length > 0) setPacks(cfg.packs);
        if (cfg.couleur_principale) setCouleurPrincipale(cfg.couleur_principale);
        if (cfg.nom_app) setNomApp(cfg.nom_app);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (unlock) {
      loadAll();
      loadPaiements();
    }
  }, [unlock, loadAll, loadPaiements]);

  const loginDG = async () => {
    if (!pin.trim() || loggingIn) return;
    setLoggingIn(true);
    setAuthError("");
    try {
      const res = await fetch("/api/dg-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      if (res.ok) {
        setUnlock(true);
        setPin("");
      } else {
        setAuthError("Code PIN DG incorrect.");
      }
    } catch {
      setAuthError("Erreur réseau lors de la vérification du PIN.");
    } finally {
      setLoggingIn(false);
    }
  };

  const genererCodeCabineUnique = async (): Promise<string> => {
    for (let i = 0; i < 6; i++) {
      const suffixe = Math.random().toString(36).substring(2, 6).toUpperCase();
      const candidat = `CAB-${suffixe}`;
      const { data: existant } = await supabase
        .from("cabine_accounts")
        .select("cabine_code")
        .eq("cabine_code", candidat)
        .maybeSingle();
      if (!existant) return candidat;
    }
    return `CAB-${Date.now().toString().slice(-5)}`;
  };

  const creerBoutiquePourCabine = async (e: any) => {
    e.preventDefault();
    if (busyAction) return;
    const nomG = newNomGerant.trim();
    const prenomG = newPrenomGerant.trim();
    const etab = newNomEtab.trim();
    const gmail = newGmail.trim().toLowerCase();
    const pwd = newPassword.trim();

    if (!nomG || !prenomG || !etab || !gmail || !pwd) {
      return alert("Remplis tous les champs : Nom, Prénom, Établissement, Gmail et Mot de passe.");
    }

    setBusyAction(true);
    try {
      const codeCabine = await genererCodeCabineUnique();
      const trialEnd = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

      const { error } = await supabase.from("cabine_accounts").insert({
        cabine_code: codeCabine,
        nom_cabine: etab,
        nom_gerant: nomG,
        prenom_gerant: prenomG,
        email_recuperation: gmail,
        mot_de_passe: pwd,
        date_ouverture: new Date().toISOString(),
        trial_end: trialEnd,
        statut: "essai",
        unites_restantes: 10,
        unites_totales: 10,
        a_achete: false,
      });

      if (error) return alert("Erreur lors de la création de la boutique : " + error.message);

      setNewNomGerant("");
      setNewPrenomGerant("");
      setNewNomEtab("");
      setNewGmail("");
      setNewPassword("");
      setShowCreateBoutique(false);
      await loadAll();
      alert(`✅ Boutique créée !\nCode cabine : ${codeCabine}\nÉtablissement : ${etab}`);
    } finally {
      setBusyAction(false);
    }
  };

  const getDateOuverture = (cab: Cabine) => new Date(cab.date_ouverture || cab.created_at || Date.now());

  const joursEssaiRestants = (cab: Cabine) => {
    const fin = cab.trial_end
      ? new Date(cab.trial_end).getTime()
      : getDateOuverture(cab).getTime() + 5 * 24 * 60 * 60 * 1000;
    return Math.max(0, Math.ceil((fin - Date.now()) / (1000 * 60 * 60 * 24)));
  };

  // Suspendu passe toujours en priorité absolue
  const getStatutReel = (cab: Cabine): "essai" | "abonne" | "expire" | "suspendu" => {
    if (cab.statut === "suspendu") return "suspendu";
    if (cab.a_achete) {
      if ((cab.unites_restantes ?? 0) <= 0) return "expire";
      return "abonne";
    }
    if (joursEssaiRestants(cab) <= 0) return "expire";
    if ((cab.unites_restantes ?? 0) <= 0) return "expire";
    return "essai";
  };

  const pctCabine = (cab: Cabine) => {
    const tot = cab.unites_totales || 10;
    const reste = cab.unites_restantes ?? 10;
    return tot > 0 ? Math.min(100, Math.max(0, Math.round(((tot - reste) / tot) * 100))) : 0;
  };

  const genererCode = async (unites: number, prix: number) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const code = `CAB${unites}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const { error } = await supabase.from("cabine_codes").insert({
        code,
        nb_unites: unites,
        prix_fc: prix,
        statut: "disponible",
      });
      if (error) return alert("Erreur lors de la génération du code : " + error.message);
      await loadAll();
      alert(`Code généré : ${code} (${unites} unités - ${prix.toLocaleString()} FC)`);
    } finally {
      setBusyAction(false);
    }
  };

  const copierCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      alert(code);
    }
  };

  const approuverPaiement = async (p: any) => {
    if (busyAction) return;
    if (
      !confirm(
        `Confirmer la réception de ${Number(p.pack_prix || 0).toLocaleString()} FC de ${p.numero_payeur} sur ${NUMERO_DG} ?\nRéf : ${p.reference_transaction}\n\nL'abonnement de ${p.cabine_code} (+${p.pack_unites} unités) sera activé instantanément.`
      )
    ) {
      return;
    }
    setBusyAction(true);
    try {
      await supabase.from("cabine_paiements").update({ statut: "approuve" }).eq("id", p.id);
      const { data: cab } = await supabase.from("cabine_accounts").select("*").eq("cabine_code", p.cabine_code).single();
      if (cab) {
        await supabase
          .from("cabine_accounts")
          .update({
            unites_restantes: (cab.unites_restantes || 0) + Number(p.pack_unites || 0),
            unites_totales: (cab.unites_totales || 0) + Number(p.pack_unites || 0),
            a_achete: true,
            statut: cab.statut === "suspendu" ? "suspendu" : "actif",
          })
          .eq("cabine_code", p.cabine_code);
      }
      await supabase.from("cabine_notifications").insert({
        cabine_code: p.cabine_code,
        titre: "✅ Abonnement activé !",
        message: `Ton dépôt de ${Number(p.pack_prix || 0).toLocaleString()} FC (Réf ${p.reference_transaction}) a été validé. Ton abonnement (+${p.pack_unites} unités) est activé instantanément.`,
        type: "achat",
      });
      await Promise.all([loadPaiements(), loadAll()]);
      alert(`✅ Abonnement activé (+${p.pack_unites} unités) pour ${p.cabine_code}`);
    } finally {
      setBusyAction(false);
    }
  };

  const marquerNonRecu = async (p: any) => {
    if (busyAction) return;
    if (
      !confirm(
        `Signaler comme NON REÇU le dépôt de ${p.cabine_code} (${Number(p.pack_prix || 0).toLocaleString()} FC - Réf ${p.reference_transaction}) ?\nLa cabine sera notifiée que le paiement n'a pas eu lieu.`
      )
    ) {
      return;
    }
    setBusyAction(true);
    try {
      await supabase.from("cabine_paiements").update({ statut: "non_recu" }).eq("id", p.id);
      await supabase.from("cabine_notifications").insert({
        cabine_code: p.cabine_code,
        titre: "❌ Paiement non reçu",
        message: `Le dépôt de ${Number(p.pack_prix || 0).toLocaleString()} FC (Réf ${p.reference_transaction}) n'a pas eu lieu sur ${NUMERO_DG}. Aucun abonnement n'a été activé.`,
        type: "alerte",
      });
      await loadPaiements();
      alert(`❌ Paiement marqué "Non reçu" et cabine ${p.cabine_code} notifiée.`);
    } finally {
      setBusyAction(false);
    }
  };

  const envoyerMessageCabine = async (cabineCode: string) => {
    if (!msgDG.trim() || busyAction) return alert("Écris ton message");
    setBusyAction(true);
    try {
      await supabase.from("cabine_notifications").insert({
        cabine_code: cabineCode,
        titre: "📩 Message du bureau DG",
        message: msgDG.trim(),
        type: "dg",
      });
      setMsgDG("");
      alert("Message envoyé à " + cabineCode);
    } finally {
      setBusyAction(false);
    }
  };

  const envoyerAToutes = async () => {
    if (!msgToutes.trim() || busyAction) return alert("Écris ton message");
    if (cabines.length === 0) return alert("Aucune cabine enregistrée");
    if (!confirm(`Envoyer ce message à toutes les ${cabines.length} cabines ?`)) return;
    setBusyAction(true);
    try {
      const rows = cabines.map(c => ({
        cabine_code: c.cabine_code,
        titre: "📩 Message du bureau DG",
        message: msgToutes.trim(),
        type: "dg",
      }));
      await supabase.from("cabine_notifications").insert(rows);
      setMsgToutes("");
      alert(`Message envoyé à ${cabines.length} cabines.`);
    } finally {
      setBusyAction(false);
    }
  };

  const voirCabine = async (cab: Cabine) => {
    setSelectedCabine(cab);
    setLoadingDetail(true);
    try {
      const [{ data: dep }, { data: prob }] = await Promise.all([
        supabase
          .from("cabine_deposits")
          .select("*")
          .eq("cabine_code", cab.cabine_code)
          .order("heure_depot", { ascending: false })
          .limit(20),
        supabase
          .from("cabine_problemes")
          .select("*")
          .eq("cabine_code", cab.cabine_code)
          .limit(20),
      ]);
      setCabineDeposits(dep || []);
      setCabineProblemes(prob || []);
    } finally {
      setLoadingDetail(false);
    }
  };

  const suspendreCabine = async (cab: Cabine) => {
    if (busyAction) return;
    if (!confirm(`Suspendre ${cab.cabine_code} - ${cab.nom_cabine} ? Les données et le journal restent intacts.`)) return;
    setBusyAction(true);
    try {
      await supabase.from("cabine_accounts").update({ statut: "suspendu" }).eq("cabine_code", cab.cabine_code);
      await supabase.from("cabine_notifications").insert({
        cabine_code: cab.cabine_code,
        titre: "⛔ Compte suspendu",
        message: "Ton compte a été suspendu par le bureau DG. Contacte le DG pour le réactiver.",
        type: "alerte",
      });
      await loadAll();
      if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, statut: "suspendu" });
      alert("Compte suspendu.");
    } finally {
      setBusyAction(false);
    }
  };

  const reactiverCabine = async (cab: Cabine) => {
    if (busyAction) return;
    if (!confirm(`Réactiver ${cab.cabine_code} - ${cab.nom_cabine} ?`)) return;
    setBusyAction(true);
    try {
      await supabase.from("cabine_accounts").update({ statut: "actif" }).eq("cabine_code", cab.cabine_code);
      await supabase.from("cabine_notifications").insert({
        cabine_code: cab.cabine_code,
        titre: "✅ Compte réactivé",
        message: "Ton compte a été réactivé par le bureau DG.",
        type: "achat",
      });
      await loadAll();
      if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, statut: "actif" });
      alert("Compte réactivé.");
    } finally {
      setBusyAction(false);
    }
  };

  const annulerAbonnement = async (cab: Cabine) => {
    if (busyAction) return;
    if (!confirm(`Annuler l'abonnement de ${cab.cabine_code} ? Les anciennes données ne sont pas supprimées.`)) return;
    setBusyAction(true);
    try {
      await supabase
        .from("cabine_accounts")
        .update({ unites_restantes: 0, a_achete: false, statut: "expire" })
        .eq("cabine_code", cab.cabine_code);
      await supabase.from("cabine_notifications").insert({
        cabine_code: cab.cabine_code,
        titre: "❌ Abonnement annulé",
        message: "Ton abonnement a été annulé par le bureau DG. Achète un nouveau pack pour continuer.",
        type: "alerte",
      });
      await loadAll();
      if (selectedCabine?.cabine_code === cab.cabine_code) {
        setSelectedCabine({ ...cab, unites_restantes: 0, a_achete: false, statut: "expire" });
      }
      alert("Abonnement annulé.");
    } finally {
      setBusyAction(false);
    }
  };

  const prolongerEssai = async (cab: Cabine, jours: number) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const base = cab.trial_end && new Date(cab.trial_end).getTime() > Date.now() ? new Date(cab.trial_end).getTime() : Date.now();
      const nouvelleFin = new Date(base + jours * 24 * 60 * 60 * 1000).toISOString();
      await supabase.from("cabine_accounts").update({ trial_end: nouvelleFin, statut: "essai" }).eq("cabine_code", cab.cabine_code);
      await supabase.from("cabine_notifications").insert({
        cabine_code: cab.cabine_code,
        titre: "🎁 Essai prolongé",
        message: `Ton essai a été prolongé de ${jours} jours par le DG (fin le ${new Date(nouvelleFin).toLocaleDateString("fr-FR")}).`,
        type: "dg",
      });
      await loadAll();
      if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, trial_end: nouvelleFin, statut: "essai" });
      alert(`Essai prolongé de ${jours} jours.`);
    } finally {
      setBusyAction(false);
    }
  };

  const ajouterUnites = async (cab: Cabine, unites: number) => {
    if (busyAction) return;
    if (!confirm(`Ajouter ${unites} unités à ${cab.cabine_code} ?`)) return;
    setBusyAction(true);
    try {
      const nextRest = (cab.unites_restantes || 0) + unites;
      const nextTot = (cab.unites_totales || 0) + unites;
      const nextStatut = cab.statut === "suspendu" ? "suspendu" : "actif";
      await supabase
        .from("cabine_accounts")
        .update({ unites_restantes: nextRest, unites_totales: nextTot, a_achete: true, statut: nextStatut })
        .eq("cabine_code", cab.cabine_code);
      await supabase.from("cabine_notifications").insert({
        cabine_code: cab.cabine_code,
        titre: "✅ Unités ajoutées par le DG",
        message: `Le DG t'a ajouté ${unites} unités. Tu as maintenant ${nextRest} unités.`,
        type: "achat",
      });
      await loadAll();
      if (selectedCabine?.cabine_code === cab.cabine_code) {
        setSelectedCabine({ ...cab, unites_restantes: nextRest, unites_totales: nextTot, a_achete: true, statut: nextStatut });
      }
      alert(`+${unites} unités ajoutées.`);
    } finally {
      setBusyAction(false);
    }
  };

  const sauvegarderParametres = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const { error } = await supabase
        .from("cabine_config")
        .upsert({ id: 1, packs, couleur_principale: couleurPrincipale, nom_app: nomApp });
      if (error) return alert("Erreur lors de l'enregistrement des paramètres : " + error.message);
      setShowParametres(false);
      alert("✅ Paramètres enregistrés.");
    } finally {
      setBusyAction(false);
    }
  };

  const changerPrixPack = (index: number, prix: number) => {
    setPacks(list => list.map((p, i) => (i === index ? { ...p, prix: Number.isNaN(prix) ? 0 : prix } : p)));
  };

  const filtered = useMemo(() => {
    return cabines.filter(c => {
      const reel = getStatutReel(c);
      if (filter !== "tous" && reel !== filter) return false;
      if (searchCabine.trim()) {
        const q = searchCabine.trim().toLowerCase();
        if (
          !c.cabine_code.toLowerCase().includes(q) &&
          !(c.nom_cabine || "").toLowerCase().includes(q) &&
          !(c.nom_gerant || "").toLowerCase().includes(q) &&
          !(c.prenom_gerant || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [cabines, filter, searchCabine]);

  const nbEssai = cabines.filter(c => getStatutReel(c) === "essai").length;
  const nbAbonne = cabines.filter(c => getStatutReel(c) === "abonne").length;
  const nbExpire = cabines.filter(c => getStatutReel(c) === "expire").length;
  const nbSuspendu = cabines.filter(c => getStatutReel(c) === "suspendu").length;
  const revenuCodes = codes.filter(c => c.statut === "utilise").reduce((s, c) => s + (Number(c.prix_fc) || 0), 0);
  const revenuPaiements = paiementsValides.reduce((s, p) => s + (Number(p.pack_prix) || 0), 0);

  if (!unlock) {
    return (
      <div style={WRAP_LOGIN}>
        <h1 style={{ fontSize: "clamp(22px, 6vw, 26px)", marginBottom: 4 }}>⚡ {nomApp} - DG</h1>
        <p style={{ fontSize: 13, color: "#64748B", marginTop: 0 }}>Direction Générale • Authentification serveur</p>
        <div style={{ ...card("#fff"), border: "1px solid #E2E8F0", textAlign: "left" }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Code PIN DG</label>
          <input
            style={input}
            type="password"
            value={pin}
            onChange={e => setPin(e.target.value)}
            placeholder="Entre le code PIN"
            onKeyDown={e => e.key === "Enter" && loginDG()}
          />
          {authError && <p style={{ color: "#DC2626", fontSize: 13, marginTop: 0 }}>{authError}</p>}
          <button style={bigBtn("#0F172A")} onClick={loginDG} disabled={loggingIn}>
            {loggingIn ? "Vérification..." : "🔓 Ouvrir le Bureau DG"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={WRAP}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: "clamp(20px, 5vw, 26px)", margin: 0 }}>📊 Bureau DG — {nomApp}</h1>
          <div style={{ fontSize: 12, color: "#64748B" }}>
            Pilotage des boutiques, paiements ({NUMERO_DG}) et abonnements
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            style={{ ...smallBtn, background: "#F97316", color: "#fff", border: "none" }}
            onClick={() => setShowCreateBoutique(!showCreateBoutique)}
          >
            ➕ Créer une boutique
          </button>
          <button style={smallBtn} onClick={() => setShowParametres(!showParametres)}>
            ⚙️ Paramètres
          </button>
          <button
            style={smallBtn}
            onClick={() => {
              loadAll();
              loadPaiements();
            }}
            disabled={loading}
          >
            {loading ? "..." : "🔄 Actualiser"}
          </button>
        </div>
      </div>

      {showCreateBoutique && (
        <form
          onSubmit={creerBoutiquePourCabine}
          style={{ background: "#FFF7ED", border: "2px solid #F97316", borderRadius: 12, padding: 14, marginTop: 12 }}
        >
          <h2 style={{ marginTop: 0, fontSize: 18 }}>🏪 Créer une boutique pour un compte cabine</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
            <div>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Nom *</label>
              <input style={input} value={newNomGerant} onChange={e => setNewNomGerant(e.target.value)} placeholder="Nom du gérant" />
            </div>
            <div>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Prénom *</label>
              <input style={input} value={newPrenomGerant} onChange={e => setNewPrenomGerant(e.target.value)} placeholder="Prénom du gérant" />
            </div>
          </div>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Nom de l'établissement (Cabine) *</label>
          <input style={input} value={newNomEtab} onChange={e => setNewNomEtab(e.target.value)} placeholder="Ex: Cabine Charge Rond-Point" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
            <div>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Gmail de récupération *</label>
              <input style={input} type="email" value={newGmail} onChange={e => setNewGmail(e.target.value)} placeholder="exemple@gmail.com" />
            </div>
            <div>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Mot de passe *</label>
              <input style={input} value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Mot de passe cabine" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="submit" style={bigBtn("#16A34A")} disabled={busyAction}>
              {busyAction ? "Création..." : "✅ Créer la boutique"}
            </button>
            <button type="button" style={smallBtn} onClick={() => setShowCreateBoutique(false)}>
              Annuler
            </button>
          </div>
        </form>
      )}

      {/* Barre de navigation professionnelle */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 14, marginBottom: 12 }}>
        {(
          [
            ["apercu", "📈 Aperçu"],
            ["paiements", `💳 Paiements (${paiements.length})`],
            ["codes", `🎟️ Codes (${codes.filter(c => c.statut !== "utilise").length})`],
            ["cabines", `🏪 Cabines (${cabines.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setOnglet(key)}
            style={{
              padding: "9px 14px",
              borderRadius: 10,
              border: onglet === key ? "2px solid #0F172A" : "1px solid #CBD5E1",
              background: onglet === key ? "#0F172A" : "#fff",
              color: onglet === key ? "#fff" : "#0F172A",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {showParametres && (
        <div style={{ background: "#FFFBEB", border: "2px solid #F97316", borderRadius: 12, padding: 14, marginBottom: 14 }}>
          <h2 style={{ marginTop: 0, fontSize: 18 }}>⚙️ Paramètres — Packs & Identité</h2>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Nom de l'application</label>
          <input style={input} value={nomApp} onChange={e => setNomApp(e.target.value)} />

          <label style={{ fontSize: 13, fontWeight: 600 }}>Couleur principale</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {["#F97316", "#16A34A", "#2563EB", "#7C3AED", "#DC2626", "#0F172A"].map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setCouleurPrincipale(c)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 99,
                  background: c,
                  border: couleurPrincipale === c ? "3px solid #000" : "1px solid #CBD5E1",
                  cursor: "pointer",
                }}
              />
            ))}
          </div>

          <label style={{ fontSize: 13, fontWeight: 600 }}>Tarifs des packs (1 unité = 1 objet)</label>
          {packs.map((p, i) => (
            <div key={p.unites} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <span style={{ width: 92, fontSize: 13 }}>
                <b>{p.unites} unités</b>
              </span>
              <input
                style={{ ...input, margin: 0 }}
                type="number"
                value={p.prix}
                onChange={e => changerPrixPack(i, Number(e.target.value))}
              />
              <span style={{ fontSize: 12, fontWeight: 600 }}>FC</span>
            </div>
          ))}
          <button style={bigBtn("#16A34A")} onClick={sauvegarderParametres} disabled={busyAction}>
            💾 Enregistrer les paramètres
          </button>
        </div>
      )}

      {onglet === "apercu" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
            <div style={card("#fff", "1px solid #E2E8F0")}>
              <b style={{ fontSize: 22 }}>{cabines.length}</b>
              <div style={{ fontSize: 12, color: "#475569" }}>Cabines total</div>
            </div>
            <div style={card("#DCFCE7")}>
              <b style={{ fontSize: 22 }}>{nbEssai}</b>
              <div style={{ fontSize: 12, color: "#166534" }}>En essai 5j</div>
            </div>
            <div style={card("#DBEAFE")}>
              <b style={{ fontSize: 22 }}>{nbAbonne}</b>
              <div style={{ fontSize: 12, color: "#1E40AF" }}>Abonnés actifs</div>
            </div>
            <div style={card("#FEE2E2")}>
              <b style={{ fontSize: 22 }}>{nbExpire}</b>
              <div style={{ fontSize: 12, color: "#991B1B" }}>Expirés</div>
            </div>
            <div style={card("#FECACA")}>
              <b style={{ fontSize: 22 }}>{nbSuspendu}</b>
              <div style={{ fontSize: 12, color: "#7F1D1D" }}>Suspendus</div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginTop: 8 }}>
            <div style={card("#FFFBEB")}>
              <b>{depositsCount} dépôts</b>
              <div style={{ fontSize: 12, color: "#475569" }}>Volume global (lecture seule)</div>
            </div>
            <div style={card("#F0FDF4")}>
              <b>{revenuPaiements.toLocaleString()} FC</b>
              <div style={{ fontSize: 12, color: "#166534" }}>Paiements approuvés</div>
            </div>
            <div style={card("#F8FAFC", "1px solid #E2E8F0")}>
              <b>{revenuCodes.toLocaleString()} FC</b>
              <div style={{ fontSize: 12, color: "#475569" }}>Codes d'activation utilisés</div>
            </div>
          </div>

          <div style={{ ...card("#fff", "1px solid #E2E8F0"), marginTop: 14 }}>
            <h3 style={{ marginTop: 0, fontSize: 16 }}>📢 Diffusion générale à toutes les cabines</h3>
            <textarea
              style={input}
              value={msgToutes}
              onChange={e => setMsgToutes(e.target.value)}
              placeholder="Ex: Maintenance prévue demain de 8h à 10h..."
            />
            <button style={bigBtn("#0F172A")} onClick={envoyerAToutes} disabled={busyAction}>
              📩 Envoyer à toutes les cabines ({cabines.length})
            </button>
          </div>
        </>
      )}

      {onglet === "paiements" && (
        <div>
          <h2 style={{ fontSize: 18, marginTop: 4 }}>
            💳 Paiements en attente — {NUMERO_DG} ({paiements.length})
          </h2>
          {paiements.length === 0 && (
            <div style={card("#F0FDF4")}>Aucun paiement en attente de validation. ✅</div>
          )}
          {paiements.map(p => (
            <div key={p.id} style={card("#FFFBEB", "1px solid #FDE68A")}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                <b>{p.cabine_code}</b>
                <span style={{ fontSize: 12, color: "#64748B" }}>
                  {p.created_at ? new Date(p.created_at).toLocaleString("fr-FR") : ""}
                </span>
              </div>
              <div style={{ marginTop: 4 }}>
                Pack : <b>{p.pack_unites} unités — {Number(p.pack_prix || 0).toLocaleString()} FC</b>
              </div>
              <div style={{ fontSize: 13 }}>
                Payeur : <b>{p.numero_payeur}</b> • Réf SMS : <b>{p.reference_transaction}</b>
              </div>

              {p.preuve_url && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>📎 Capture du dépôt :</div>
                  <a href={p.preuve_url} target="_blank" rel="noreferrer">
                    <img
                      src={p.preuve_url}
                      alt="Capture dépôt"
                      style={{ width: "100%", maxHeight: 300, objectFit: "contain", borderRadius: 10, background: "#fff", border: "1px solid #CBD5E1" }}
                    />
                  </a>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginTop: 10 }}>
                <button style={bigBtn("#16A34A")} onClick={() => approuverPaiement(p)} disabled={busyAction}>
                  ✅ Valider (+{p.pack_unites} u)
                </button>
                <button style={bigBtn("#DC2626")} onClick={() => marquerNonRecu(p)} disabled={busyAction}>
                  ❌ Non reçu
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {onglet === "codes" && (
        <div>
          <h2 style={{ fontSize: 18, marginTop: 4 }}>🎟️ Générer un code d'activation</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
            {packs.map(p => (
              <button
                key={p.unites}
                style={{ ...bigBtn(couleurPrincipale) }}
                onClick={() => genererCode(p.unites, p.prix)}
                disabled={busyAction}
              >
                + {p.unites} unités — {Number(p.prix || 0).toLocaleString()} FC
              </button>
            ))}
          </div>

          <h3 style={{ fontSize: 16, marginTop: 14 }}>Codes récents</h3>
          {codes.slice(0, 15).map(c => (
            <div key={c.id} style={card(c.statut === "utilise" ? "#F0FDF4" : "#fff", "1px solid #E2E8F0")}>
              <b style={{ overflowWrap: "anywhere" }}>{c.code}</b> • {c.nb_unites || "?"} unités •{" "}
              {Number(c.prix_fc || 0).toLocaleString()} FC •{" "}
              {c.statut === "utilise" ? `✅ Utilisé par ${c.utilise_par || "cabine"}` : "🟡 Disponible"}
              {c.statut !== "utilise" && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 6, marginTop: 8 }}>
                  <button style={smallBtn} onClick={() => copierCode(c.code)}>
                    {copied === c.code ? "✅ Copié !" : "📋 Copier"}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Ton code ${nomApp} : ${c.code} — ${c.nb_unites} unités (${c.prix_fc} FC).`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      ...smallBtn,
                      textDecoration: "none",
                      color: "#0F172A",
                      textAlign: "center",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    💬 WhatsApp
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {onglet === "cabines" && (
        <div>
          <h2 style={{ fontSize: 18, marginTop: 4 }}>🏪 Répertoire des cabines</h2>
          <p style={{ fontSize: 12, color: "#64748B", marginTop: 0 }}>
            Consultation en lecture seule des journaux et dépôts. Le nom de cabine reste géré par le gérant.
          </p>
          <input
            style={input}
            value={searchCabine}
            onChange={e => setSearchCabine(e.target.value)}
            placeholder="Rechercher par code (CAB-001), nom ou gérant..."
          />

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            {(["tous", "essai", "abonne", "expire", "suspendu"] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "7px 13px",
                  borderRadius: 20,
                  border: filter === f ? "2px solid #0F172A" : "1px solid #CBD5E1",
                  background: filter === f ? "#0F172A" : "#fff",
                  color: filter === f ? "#fff" : "#0F172A",
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                {f === "tous"
                  ? `Tous (${cabines.length})`
                  : f === "essai"
                  ? `Essai (${nbEssai})`
                  : f === "abonne"
                  ? `Abonnés (${nbAbonne})`
                  : f === "expire"
                  ? `Expirés (${nbExpire})`
                  : `Suspendus (${nbSuspendu})`}
              </button>
            ))}
          </div>

          {filtered.map(cab => {
            const reel = getStatutReel(cab);
            const couleur = reel === "suspendu" ? "#FECACA" : reel === "essai" ? "#DCFCE7" : reel === "abonne" ? "#DBEAFE" : "#FEE2E2";
            const pct = pctCabine(cab);
            const label =
              reel === "suspendu"
                ? "⛔ Suspendu"
                : reel === "essai"
                ? `🎁 Essai (${joursEssaiRestants(cab)}j / 5)`
                : reel === "abonne"
                ? `✅ Abonné (${cab.unites_restantes ?? 0} u)`
                : "⏰ Expiré";

            return (
              <div key={cab.cabine_code} onClick={() => voirCabine(cab)} style={card(couleur)}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <b>
                    {cab.cabine_code} • {cab.nom_cabine || "Ma Cabine"}
                  </b>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{label}</span>
                </div>
                <div style={{ fontSize: 12, marginTop: 4, color: "#334155" }}>
                  Gérant : <b>{cab.prenom_gerant || ""} {cab.nom_gerant || "-"}</b> • Ouverture : {getDateOuverture(cab).toLocaleDateString("fr-FR")} • Unités :{" "}
                  <b>
                    {cab.unites_restantes ?? 0} / {cab.unites_totales || 10}
                  </b>{" "}
                  ({pct}% consommé {pct >= 90 ? "🔴" : pct >= 80 ? "⚠️" : ""})
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && <p>Aucune cabine trouvée.</p>}
        </div>
      )}

      {selectedCabine && (
        <div style={{ background: "#fff", border: "2px solid #0F172A", borderRadius: 14, padding: "clamp(12px, 4vw, 18px)", marginTop: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18, overflowWrap: "anywhere" }}>
              📁 {selectedCabine.cabine_code} — {selectedCabine.nom_cabine || "Ma Cabine"}
            </h3>
            <button style={smallBtn} onClick={() => setSelectedCabine(null)}>
              ✖ Fermer
            </button>
          </div>

          <p style={{ fontSize: 13, marginTop: 10 }}>
            Gérant : <b>{selectedCabine.prenom_gerant || ""} {selectedCabine.nom_gerant || "-"}</b> • Gmail : <b>{selectedCabine.email_recuperation || "-"}</b>
            <br />
            Statut : <b>{getStatutReel(selectedCabine)}</b> • Unités :{" "}
            <b>
              {selectedCabine.unites_restantes ?? 0} / {selectedCabine.unites_totales || 10}
            </b>{" "}
            ({pctCabine(selectedCabine)}%)
            <br />
            Essai restant : <b>{joursEssaiRestants(selectedCabine)}j / 5</b> • Fin essai :{" "}
            {selectedCabine.trial_end ? new Date(selectedCabine.trial_end).toLocaleDateString("fr-FR") : "-"}
          </p>

          <h4 style={{ marginBottom: 6 }}>🎛️ Contrôle d'accès & abonnement</h4>
          <div style={{ background: "#F8FAFC", padding: 12, borderRadius: 12, border: "1px solid #E2E8F0" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
              {selectedCabine.statut === "suspendu" ? (
                <button style={bigBtn("#16A34A")} onClick={() => reactiverCabine(selectedCabine)} disabled={busyAction}>
                  ✅ Réactiver le compte
                </button>
              ) : (
                <button style={bigBtn("#DC2626")} onClick={() => suspendreCabine(selectedCabine)} disabled={busyAction}>
                  ⛔ Suspendre le compte
                </button>
              )}
              <button style={bigBtn("#F97316")} onClick={() => annulerAbonnement(selectedCabine)} disabled={busyAction}>
                ❌ Annuler l'abonnement
              </button>
              <button style={bigBtn("#0F172A")} onClick={() => prolongerEssai(selectedCabine, 5)} disabled={busyAction}>
                🎁 +5 jours d'essai
              </button>
            </div>
          </div>

          <h4 style={{ marginBottom: 6 }}>🪙 Crédit manuel d'unités</h4>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
            {packs.map(p => (
              <button
                key={p.unites}
                style={bigBtn("#16A34A")}
                onClick={() => ajouterUnites(selectedCabine, p.unites)}
                disabled={busyAction}
              >
                + {p.unites} unités
              </button>
            ))}
          </div>

          <h4 style={{ marginBottom: 6 }}>📩 Message direct au gérant</h4>
          <textarea
            style={input}
            value={msgDG}
            onChange={e => setMsgDG(e.target.value)}
            placeholder="Écrire un message pour cette cabine..."
          />
          <button style={bigBtn("#0F172A")} onClick={() => envoyerMessageCabine(selectedCabine.cabine_code)} disabled={busyAction}>
            Envoyer à {selectedCabine.cabine_code}
          </button>

          {loadingDetail ? (
            <p>Chargement de l'historique de la cabine...</p>
          ) : (
            <>
              <h4 style={{ marginBottom: 6 }}>📕 Carnet / Problèmes ({cabineProblemes.length})</h4>
              {cabineProblemes.map((p: any) => (
                <div key={p.id} style={card("#FEF2F2")}>
                  <b>Jeton N°{p.jeton}</b> — {p.nom_complet || "-"} ({p.telephone || "-"})
                  {p.description && <div style={{ fontSize: 12, marginTop: 4 }}>{p.description}</div>}
                </div>
              ))}
              {cabineProblemes.length === 0 && <p style={{ fontSize: 13, color: "#64748B" }}>Aucun problème signalé.</p>}

              <h4 style={{ marginBottom: 6 }}>Derniers dépôts (20 max)</h4>
              {cabineDeposits.map((d: any) => (
                <div key={d.id} style={card("#F8FAFC", "1px solid #E2E8F0")}>
                  <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client} • <b>{d.statut}</b> •{" "}
                  {new Date(d.heure_depot).toLocaleString("fr-FR")}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
                    {d.photo1 && (
                      <img
                        src={d.photo1}
                        alt=""
                        loading="lazy"
                        style={{ width: "100%", borderRadius: 8, aspectRatio: "4/3", objectFit: "cover" }}
                      />
                    )}
                    {d.photo2 && (
                      <img
                        src={d.photo2}
                        alt=""
                        loading="lazy"
                        style={{ width: "100%", borderRadius: 8, aspectRatio: "4/3", objectFit: "cover" }}
                      />
                    )}
                  </div>
                </div>
              ))}
              {cabineDeposits.length === 0 && <p style={{ fontSize: 13, color: "#64748B" }}>Aucun dépôt enregistré.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

const card = (bg: string, border = "none"): any => ({
  background: bg,
  border,
  padding: "clamp(10px, 3vw, 13px)",
  borderRadius: 12,
  marginBottom: 8,
  cursor: "pointer",
  overflowWrap: "break-word",
});

const input: any = {
  width: "100%",
  padding: "clamp(10px, 3vw, 12px)",
  borderRadius: 10,
  border: "1px solid #CBD5E1",
  margin: "6px 0 12px",
  boxSizing: "border-box",
  fontSize: 15,
  background: "#fff",
};

const bigBtn = (bg: string): any => ({
  width: "100%",
  padding: "clamp(11px, 3vw, 13px)",
  borderRadius: 10,
  border: "none",
  background: bg,
  color: "#fff",
  fontWeight: 700,
  marginBottom: 8,
  cursor: "pointer",
  fontSize: 14,
});

const smallBtn: any = {
  padding: "9px 12px",
  borderRadius: 10,
  border: "1px solid #CBD5E1",
  background: "#fff",
  color: "#0F172A",
  cursor: "pointer",
  fontSize: 13,
  fontWeight: 600,
};
