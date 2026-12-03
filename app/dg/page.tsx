"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Cabine = {
  cabine_code: string;
  nom_cabine: string;
  date_ouverture: string;
  trial_end: string;
  statut: string;
  abonnement_fin: string | null;
  unites_restantes?: number;
  unites_totales?: number;
  a_achete?: boolean;
};

const PACKS_DEFAUT = [
  { unites: 50, prix: 5000 },
  { unites: 100, prix: 10000 },
  { unites: 150, prix: 15000 },
  { unites: 200, prix: 20000 },
  { unites: 300, prix: 30000 },
];
const NUMERO_DG = "0825888889";

const WRAP: any = { width: "100%", maxWidth: "min(900px, 100%)", margin: "0 auto", padding: "clamp(10px, 3vw, 16px)", paddingBottom: "calc(40px + env(safe-area-inset-bottom))", boxSizing: "border-box" };
const WRAP_LOGIN: any = { width: "100%", maxWidth: "min(400px, 100%)", margin: "clamp(20px, 10vh, 40px) auto", padding: "clamp(12px, 4vw, 16px)", textAlign: "center", boxSizing: "border-box" };

export default function DG() {
  const [pin, setPin] = useState("");
  const [unlock, setUnlock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cabines, setCabines] = useState<Cabine[]>([]);
  const [codes, setCodes] = useState<any[]>([]);
  const [depositsCount, setDepositsCount] = useState(0);
  const [filter, setFilter] = useState<"tous" | "essai" | "abonne" | "expire" | "suspendu">("tous");
  const [searchCabine, setSearchCabine] = useState("");
  const [selectedCabine, setSelectedCabine] = useState<Cabine | null>(null);
  const [cabineDeposits, setCabineDeposits] = useState<any[]>([]);
  const [cabineProblemes, setCabineProblemes] = useState<any[]>([]);
  const [copied, setCopied] = useState("");
  const [paiements, setPaiements] = useState<any[]>([]);
  const [msgDG, setMsgDG] = useState("");
  const [msgToutes, setMsgToutes] = useState("");
  const [packs, setPacks] = useState(PACKS_DEFAUT);
  const [couleurPrincipale, setCouleurPrincipale] = useState("#F97316");
  const [nomApp, setNomApp] = useState("Cabine Charge");
  const [showParametres, setShowParametres] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    const { data: c } = await supabase.from("cabine_accounts").select("*").order("date_ouverture", { ascending: false });
    if (c) setCabines(c);
    const { data: co } = await supabase.from("cabine_codes").select("*").order("created_at", { ascending: false });
    if (co) setCodes(co);
    const { count } = await supabase.from("cabine_deposits").select("*", { count: "exact", head: true });
    setDepositsCount(count || 0);
    const { data: cfg } = await supabase.from("cabine_config").select("*").eq("id", 1).single();
    if (cfg) {
      if (cfg.packs) setPacks(cfg.packs);
      if (cfg.couleur_principale) setCouleurPrincipale(cfg.couleur_principale);
      if (cfg.nom_app) setNomApp(cfg.nom_app);
    }
    setLoading(false);
  };

  const loadPaiements = async () => {
    const { data } = await supabase.from("cabine_paiements").select("*").eq("statut", "en_attente").order("created_at", { ascending: false });
    if (data) setPaiements(data);
  };

  useEffect(() => { if (unlock) { loadAll(); loadPaiements(); } }, [unlock]);

  const loginDG = async () => {
    const res = await fetch("/api/dg-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
    if (res.ok) setUnlock(true);
    else alert("PIN incorrect");
  };

  const joursEssaiRestants = (cab: Cabine) => {
    const fin = cab.trial_end ? new Date(cab.trial_end).getTime() : new Date(cab.date_ouverture).getTime() + 5 * 24 * 60 * 60 * 1000;
    return Math.max(0, Math.ceil((fin - Date.now()) / (1000 * 60 * 60 * 24)));
  };

  // ✅ INTÉGRÉ : suspendu passe AVANT tout le reste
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
    return tot > 0 ? Math.round(((tot - reste) / tot) * 100) : 0;
  };

  const genererCode = async (unites: number, prix: number) => {
    const code = `CAB${unites}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const { error } = await supabase.from("cabine_codes").insert({ code, nb_unites: unites, prix_fc: prix });
    if (error) return alert("Erreur : réessaie");
    alert(`Code généré : ${code} - ${unites} unités - ${prix.toLocaleString()} FC`);
    loadAll();
  };

  const copierCode = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(""), 2000); }
    catch { alert(code); }
  };

  const approuverPaiement = async (p: any) => {
    if (!confirm(`Tu as bien reçu ${p.pack_prix.toLocaleString()} FC de ${p.numero_payeur} sur ${NUMERO_DG} ?\nRéf : ${p.reference_transaction}\n\nSi oui, ${p.pack_unites} unités seront ajoutées à ${p.cabine_code}.`)) return;
    await supabase.from("cabine_paiements").update({ statut: "approuve" }).eq("id", p.id);
    const { data: cab } = await supabase.from("cabine_accounts").select("*").eq("cabine_code", p.cabine_code).single();
    if (cab) {
      await supabase.from("cabine_accounts").update({ unites_restantes: (cab.unites_restantes || 0) + p.pack_unites, unites_totales: (cab.unites_totales || 0) + p.pack_unites, a_achete: true, statut: "actif" }).eq("cabine_code", p.cabine_code);
    }
    await supabase.from("cabine_notifications").insert({ cabine_code: p.cabine_code, titre: "✅ Paiement validé !", message: `Ton paiement de ${p.pack_prix.toLocaleString()} FC (Réf ${p.reference_transaction}) a été validé. +${p.pack_unites} unités ajoutées. Merci !`, type: "achat" });
    alert(`✅ ${p.pack_unites} unités ajoutées à ${p.cabine_code}`);
    loadPaiements(); loadAll();
  };

  const refuserPaiement = async (p: any) => {
    if (!confirm(`Refuser ce paiement ? ${p.cabine_code} - ${p.pack_prix.toLocaleString()} FC - Réf ${p.reference_transaction}`)) return;
    await supabase.from("cabine_paiements").update({ statut: "refuse" }).eq("id", p.id);
    await supabase.from("cabine_notifications").insert({ cabine_code: p.cabine_code, titre: "❌ Paiement non trouvé", message: `On n'a pas trouvé ton paiement de ${p.pack_prix.toLocaleString()} FC (Réf ${p.reference_transaction}) sur ${NUMERO_DG}. Vérifie ton SMS et renvoie le bon code.`, type: "alerte" });
    loadPaiements();
  };

  const envoyerMessageCabine = async (cabineCode: string) => {
    if (!msgDG.trim()) return alert("Écris ton message");
    await supabase.from("cabine_notifications").insert({ cabine_code: cabineCode, titre: "📩 Message du bureau DG", message: msgDG.trim(), type: "dg" });
    alert("Message envoyé à " + cabineCode);
    setMsgDG("");
  };

  const envoyerAToutes = async () => {
    if (!msgToutes.trim()) return alert("Écris ton message");
    if (!confirm(`Envoyer à ${cabines.length} cabines ?`)) return;
    const rows = cabines.map(c => ({ cabine_code: c.cabine_code, titre: "📩 Message du bureau DG", message: msgToutes.trim(), type: "dg" }));
    await supabase.from("cabine_notifications").insert(rows);
    alert("Message envoyé à toutes les cabines !");
    setMsgToutes("");
  };

  const voirCabine = async (cab: Cabine) => {
    setSelectedCabine(cab);
    const { data } = await supabase.from("cabine_deposits").select("*").eq("cabine_code", cab.cabine_code).order("heure_depot", { ascending: false }).limit(20);
    if (data) setCabineDeposits(data);
    const { data: p } = await supabase.from("cabine_problemes").select("*").eq("cabine_code", cab.cabine_code).order("created_at", { ascending: false }).limit(10);
    if (p) setCabineProblemes(p);
  };

  // --- CONTRÔLE DG : suspendre / réactiver / annuler / prolonger ---
  const suspendreCabine = async (cab: Cabine) => {
    if (!confirm(`⛔ Suspendre ${cab.cabine_code} - ${cab.nom_cabine} ?\nLe gérant ne pourra plus faire de dépôt, même s'il a des unités.\nSes données, son journal et ses dépôts restent intacts, il ne perd rien.`)) return;
    await supabase.from("cabine_accounts").update({ statut: "suspendu" }).eq("cabine_code", cab.cabine_code);
    await supabase.from("cabine_notifications").insert({ cabine_code: cab.cabine_code, titre: "⛔ Compte suspendu", message: "Ton compte a été suspendu par le bureau DG. Contacte le DG pour le réactiver. Tes données sont intactes.", type: "alerte" });
    alert("Compte suspendu. Ses données ne sont pas touchées.");
    loadAll();
    if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, statut: "suspendu" });
  };

  const reactiverCabine = async (cab: Cabine) => {
    if (!confirm(`✅ Réactiver ${cab.cabine_code} - ${cab.nom_cabine} ?\nIl pourra reprendre le travail avec ses unités restantes.`)) return;
    await supabase.from("cabine_accounts").update({ statut: "actif" }).eq("cabine_code", cab.cabine_code);
    await supabase.from("cabine_notifications").insert({ cabine_code: cab.cabine_code, titre: "✅ Compte réactivé", message: "Ton compte a été réactivé par le bureau DG. Tu peux reprendre le travail.", type: "achat" });
    alert("Compte réactivé");
    loadAll();
    if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, statut: "actif" });
  };

  const annulerAbonnement = async (cab: Cabine) => {
    if (!confirm(`❌ Annuler l'abonnement de ${cab.cabine_code} ?\nIl perdra l'accès à ses ${cab.unites_restantes ?? 0} unités restantes.\n⚠️ Ses dépôts, son journal et ses photos NE seront PAS supprimés.`)) return;
    await supabase.from("cabine_accounts").update({ unites_restantes: 0, a_achete: false, statut: "expire" }).eq("cabine_code", cab.cabine_code);
    await supabase.from("cabine_notifications").insert({ cabine_code: cab.cabine_code, titre: "❌ Abonnement annulé", message: "Ton abonnement a été annulé par le bureau DG. Tes anciennes données restent visibles. Achète un nouveau pack pour continuer.", type: "alerte" });
    alert("Abonnement annulé. Données conservées.");
    loadAll();
    if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, unites_restantes: 0, a_achete: false, statut: "expire" });
  };

  const prolongerEssai = async (cab: Cabine, jours: number) => {
    const base = cab.trial_end && new Date(cab.trial_end).getTime() > Date.now() ? new Date(cab.trial_end).getTime() : Date.now();
    const nouvelleFin = new Date(base + jours * 24 * 60 * 60 * 1000).toISOString();
    await supabase.from("cabine_accounts").update({ trial_end: nouvelleFin, statut: "essai" }).eq("cabine_code", cab.cabine_code);
    await supabase.from("cabine_notifications").insert({ cabine_code: cab.cabine_code, titre: "🎁 Essai prolongé", message: `Ton essai a été prolongé de ${jours} jours par le DG. Nouvelle fin : ${new Date(nouvelleFin).toLocaleDateString("fr-FR")}.`, type: "dg" });
    alert(`Essai prolongé de ${jours} jours ! Nouvelle fin : ${new Date(nouvelleFin).toLocaleDateString("fr-FR")}`);
    loadAll();
    if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, trial_end: nouvelleFin, statut: "essai" });
  };

  const ajouterUnites = async (cab: Cabine, unites: number) => {
    if (!confirm(`Ajouter ${unites} unités à ${cab.cabine_code} ?`)) return;
    await supabase.from("cabine_accounts").update({ unites_restantes: (cab.unites_restantes || 0) + unites, unites_totales: (cab.unites_totales || 0) + unites, a_achete: true, statut: "actif" }).eq("cabine_code", cab.cabine_code);
    await supabase.from("cabine_notifications").insert({ cabine_code: cab.cabine_code, titre: "✅ Unités ajoutées par le DG", message: `Le DG t'a ajouté ${unites} unités. Tu as maintenant ${(cab.unites_restantes || 0) + unites} unités.`, type: "achat" });
    loadAll();
    if (selectedCabine?.cabine_code === cab.cabine_code) setSelectedCabine({ ...cab, unites_restantes: (cab.unites_restantes || 0) + unites, unites_totales: (cab.unites_totales || 0) + unites, a_achete: true, statut: "actif" });
    alert(`+${unites} unités ajoutées !`);
  };

  const sauvegarderParametres = async () => {
    const { error } = await supabase.from("cabine_config").upsert({ id: 1, packs, couleur_principale: couleurPrincipale, nom_app: nomApp });
    if (error) return alert("Crée d'abord la table cabine_config dans Supabase, puis réessaie.");
    alert(`✅ Paramètres enregistrés !\nNom : ${nomApp}\nCouleur : ${couleurPrincipale}\nPacks : ${packs.map(p => `${p.unites}u=${p.prix}FC`).join(", ")}`);
    setShowParametres(false);
  };

  const changerPrixPack = (index: number, prix: number) => {
    setPacks(list => list.map((p, i) => i === index ? { ...p, prix } : p));
  };

  const filtered = cabines.filter(c => {
    const reel = getStatutReel(c);
    if (filter !== "tous" && reel !== filter) return false;
    if (searchCabine) {
      const q = searchCabine.toLowerCase();
      if (!c.cabine_code.toLowerCase().includes(q) && !(c.nom_cabine || "").toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const nbEssai = cabines.filter(c => getStatutReel(c) === "essai").length;
  const nbAbonne = cabines.filter(c => getStatutReel(c) === "abonne").length;
  const nbExpire = cabines.filter(c => getStatutReel(c) === "expire").length;
  const nbSuspendu = cabines.filter(c => getStatutReel(c) === "suspendu").length;
  const revenu = codes.filter(c => c.statut === "utilise").reduce((s, c) => s + (c.prix_fc || 0), 0);
    if (!unlock) {
    return (
      <div style={WRAP_LOGIN}>
        <h1 style={{ fontSize: "clamp(20px, 6vw, 26px)" }}>⚡ {nomApp} - DG</h1>
        <p style={{ fontSize: 13, color: "#64748B" }}>Espace DG - Vérifié par serveur, PIN jamais dans le code</p>
        <input style={input} type="password" value={pin} onChange={e => setPin(e.target.value)} placeholder="Code PIN DG" onKeyDown={e => e.key === "Enter" && loginDG()} />
        <button style={bigBtn("#0F172A")} onClick={loginDG}>🔓 ENTRER</button>
      </div>
    );
  }

  return (
    <div style={WRAP}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: "clamp(20px, 5vw, 28px)", margin: 0 }}>📊 DG - {nomApp}</h1>
        <div style={{ display: "flex", gap: 6 }}>
          <button style={{ ...smallBtn, width: "auto", whiteSpace: "nowrap" }} onClick={() => setShowParametres(!showParametres)}>⚙️ Paramètres</button>
          <button style={{ ...smallBtn, width: "auto", whiteSpace: "nowrap" }} onClick={() => { loadAll(); loadPaiements(); }}>{loading ? "..." : "🔄 Actualiser"}</button>
        </div>
      </div>

      {showParametres && (
        <div style={{ background: "#FFFBEB", border: "2px solid #F97316", borderRadius: 12, padding: 14, marginTop: 12 }}>
          <h2 style={{ marginTop: 0 }}>⚙️ Paramètres - Prix & Design</h2>
          <p style={{ fontSize: 13 }}>Change les prix et le design ici, sans toucher au code.</p>
          <label>Nom de l'app</label>
          <input style={input} value={nomApp} onChange={e => setNomApp(e.target.value)} placeholder="Cabine Charge" />
          <label>Couleur principale</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {["#F97316", "#16A34A", "#2563EB", "#7C3AED", "#DC2626", "#0F172A"].map(c => (
              <button key={c} onClick={() => setCouleurPrincipale(c)} style={{ width: 40, height: 40, borderRadius: 99, background: c, border: couleurPrincipale === c ? "3px solid #000" : "1px solid #E2E8F0", cursor: "pointer" }} />
            ))}
          </div>
          <p style={{ fontSize: 12 }}>Couleur : <b>{couleurPrincipale}</b> - Aperçu : <span style={{ background: couleurPrincipale, color: "#fff", padding: "4px 10px", borderRadius: 20 }}>Bouton {nomApp}</span></p>
          <label>Prix des packs (1 unité = 1 objet)</label>
          {packs.map((p, i) => (
            <div key={p.unites} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <span style={{ width: 90, fontSize: 14 }}><b>{p.unites} unités</b></span>
              <input style={{ ...input, margin: 0 }} type="number" value={p.prix} onChange={e => changerPrixPack(i, Number(e.target.value))} />
              <span style={{ fontSize: 12 }}>FC</span>
            </div>
          ))}
          <button style={bigBtn("#16A34A")} onClick={sauvegarderParametres}>💾 ENREGISTRER LES PRIX & LE DESIGN</button>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "clamp(6px, 2vw, 8px)", marginTop: 12 }}>
        <div style={card("#fff")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{cabines.length}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Cabines total</div></div>
        <div style={card("#DCFCE7")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{nbEssai}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>En essai 5j</div></div>
        <div style={card("#DBEAFE")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{nbAbonne}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Abonnés</div></div>
        <div style={card("#FEE2E2")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{nbExpire}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Expirés</div></div>
        <div style={card("#FEE2E2")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{nbSuspendu}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Suspendus</div></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8, marginTop: 8 }}>
        <div style={card("#FFFBEB")}><b>{depositsCount} dépôts</b><div>Toutes cabines - Lecture seule</div></div>
        <div style={card("#F0FDF4")}><b>{revenu.toLocaleString()} FC</b><div>Revenu codes utilisés</div></div>
      </div>

      <h2 style={{ fontSize: "clamp(17px, 4.5vw, 20px)", marginTop: 20 }}>💳 Paiements en attente - {NUMERO_DG} ({paiements.length})</h2>
      {paiements.length === 0 && <p>Aucun paiement en attente. ✅</p>}
      {paiements.map(p => (
        <div key={p.id} style={card("#FFFBEB")}>
          <b>{p.cabine_code}</b> - {new Date(p.created_at).toLocaleString("fr-FR")}<br />
          Pack : <b>{p.pack_unites} unités - {p.pack_prix.toLocaleString()} FC</b><br />
          Payeur : <b>{p.numero_payeur}</b><br />
          Réf transaction : <b>{p.reference_transaction}</b><br />
          <div style={{ fontSize: 12 }}>👉 Vérifie si tu as reçu {p.pack_prix.toLocaleString()} FC sur {NUMERO_DG}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 6, marginTop: 8 }}>
            <button style={bigBtn("#16A34A")} onClick={() => approuverPaiement(p)}>✅ J'AI REÇU - VALIDER</button>
            <button style={bigBtn("#DC2626")} onClick={() => refuserPaiement(p)}>❌ REFUSER</button>
          </div>
        </div>
      ))}
      <button style={smallBtn} onClick={loadPaiements}>🔄 Actualiser les paiements</button>

      <h2 style={{ fontSize: "clamp(17px, 4.5vw, 20px)", marginTop: 20 }}>📩 Message à toutes les cabines</h2>
      <textarea style={input} value={msgToutes} onChange={e => setMsgToutes(e.target.value)} placeholder="Ex: Maintenance demain de 8h à 10h..." />
      <button style={bigBtn("#0F172A")} onClick={envoyerAToutes}>📩 Envoyer à toutes les cabines ({cabines.length})</button>

      <h2 style={{ fontSize: "clamp(17px, 4.5vw, 20px)" }}>🎟️ Générer un code - Par unités</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
        {packs.map(p => (
          <button key={p.unites} style={{ ...bigBtn("#16A34A"), background: couleurPrincipale }} onClick={() => genererCode(p.unites, p.prix)}>+ {p.unites} unités - {p.prix.toLocaleString()} FC</button>
        ))}
      </div>

      <h3>Codes récents</h3>
      {codes.slice(0, 10).map(c => (
        <div key={c.id} style={card(c.statut === "utilise" ? "#F0FDF4" : "#fff")}>
          <b style={{ overflowWrap: "anywhere" }}>{c.code}</b> • {c.nb_unites || "?"} unités • {c.prix_fc?.toLocaleString()} FC • {c.statut === "utilise" ? `✅ Utilisé par ${c.utilise_par}` : "🟡 Disponible"}
          {c.statut !== "utilise" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 6, marginTop: 6 }}>
              <button style={smallBtn} onClick={() => copierCode(c.code)}>{copied === c.code ? "✅ Copié !" : "📋 Copier"}</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`Ton code ${nomApp} : ${c.code} - ${c.nb_unites} unités - ${c.prix_fc} FC.`)}`} target="_blank" style={{ ...smallBtn, textDecoration: "none", color: "#000", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center" }}>💬 WhatsApp</a>
            </div>
          )}
        </div>
      ))}

      <h2 style={{ fontSize: "clamp(17px, 4.5vw, 20px)" }}>🏪 Toutes les cabines</h2>
      <p style={{ fontSize: 12, color: "#64748B" }}>🔒 Le DG voit les cabines en lecture seule. Il ne peut pas changer le nom d'une cabine, ni supprimer son journal ou ses données. C'est le gérant qui gère son profil.</p>
      <input style={input} value={searchCabine} onChange={e => setSearchCabine(e.target.value)} placeholder="Rechercher CAB-001 ou nom..." />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {(["tous", "essai", "abonne", "expire", "suspendu"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "8px 14px", borderRadius: 20, border: filter === f ? "2px solid #0F172A" : "1px solid #E2E8F0", background: filter === f ? "#0F172A" : "#fff", color: filter === f ? "#fff" : "#000", fontSize: "clamp(12px, 3.5vw, 14px)" }}>
            {f === "tous" ? `Tous (${cabines.length})` : f === "essai" ? `Essai (${nbEssai})` : f === "abonne" ? `Abonnés (${nbAbonne})` : f === "expire" ? `Expirés (${nbExpire})` : `Suspendus (${nbSuspendu})`}
          </button>
        ))}
      </div>

      {filtered.map(cab => {
        const reel = getStatutReel(cab);
        const couleur = reel === "suspendu" ? "#FECACA" : reel === "essai" ? "#DCFCE7" : reel === "abonne" ? "#DBEAFE" : "#FEE2E2";
        const pct = pctCabine(cab);
        const label = reel === "suspendu" ? "⛔ Suspendu par le DG" : reel === "essai" ? `🎁 Essai - ${joursEssaiRestants(cab)}j / 5` : reel === "abonne" ? `✅ Abonné - ${cab.unites_restantes ?? 0} unités` : "⏰ Expiré / Bloqué";
        return (
          <div key={cab.cabine_code} onClick={() => voirCabine(cab)} style={card(couleur)}>
            <b>{cab.cabine_code}</b> • {cab.nom_cabine}<br />
            <span style={{ fontSize: 13 }}>Ouverture : {new Date(cab.date_ouverture).toLocaleDateString("fr-FR")} • {label}</span><br />
            <span style={{ fontSize: 13 }}>🪙 {cab.unites_restantes ?? 0} / {cab.unites_totales || 10} unités - {pct}% consommé {pct >= 90 ? "🔴" : pct >= 80 ? "⚠️" : ""}</span><br />
            <span style={{ fontSize: 12, color: "#475569" }}>Clique pour contrôler : suspendre / réactiver / annuler / prolonger / envoyer un message</span>
          </div>
        );
      })}
      {filtered.length === 0 && <p>Aucune cabine dans ce filtre.</p>}

      {selectedCabine && (
        <div style={{ background: "#fff", border: "2px solid #0F172A", borderRadius: 12, padding: "clamp(12px, 4vw, 16px)", marginTop: 16 }}>
          <h3 style={{ fontSize: "clamp(16px, 4.5vw, 19px)", overflowWrap: "anywhere" }}>📁 {selectedCabine.cabine_code} - {selectedCabine.nom_cabine}</h3>
          <p style={{ fontSize: 12, color: "#64748B" }}>🔒 Nom géré par le gérant lui-même. Le DG ne peut pas le changer.</p>
          <p>Statut : <b>{getStatutReel(selectedCabine)}</b><br />
          Essai : {joursEssaiRestants(selectedCabine)}j / 5 restants - Fin : {selectedCabine.trial_end ? new Date(selectedCabine.trial_end).toLocaleDateString("fr-FR") : "-"}<br />
          Unités : <b>{selectedCabine.unites_restantes ?? 0} / {selectedCabine.unites_totales || 10}</b> - {pctCabine(selectedCabine)}% consommé<br />
          A acheté : {selectedCabine.a_achete ? "Oui ✅" : "Non - Essai"}</p>

          <h4>🎛️ Contrôle DG - Abonnement</h4>
          <div style={{ background: "#F8FAFC", padding: 12, borderRadius: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
              {selectedCabine.statut === "suspendu" ? (
                <button style={bigBtn("#16A34A")} onClick={() => reactiverCabine(selectedCabine)}>✅ RÉACTIVER LE COMPTE</button>
              ) : (
                <button style={bigBtn("#DC2626")} onClick={() => suspendreCabine(selectedCabine)}>⛔ SUSPENDRE LE COMPTE</button>
              )}
              <button style={bigBtn("#F97316")} onClick={() => annulerAbonnement(selectedCabine)}>❌ ANNULER L'ABONNEMENT</button>
              <button style={bigBtn("#0F172A")} onClick={() => prolongerEssai(selectedCabine, 5)}>🎁 +5 JOURS D'ESSAI</button>
            </div>
            <p style={{ fontSize: 12, color: "#64748B" }}>Suspendre / Annuler ne supprime jamais les données. Le journal, les dépôts et les photos restent intacts.</p>
          </div>

          <h4>🪙 Ajouter des unités manuellement</h4>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
            {packs.map(p => (
              <button key={p.unites} style={bigBtn("#16A34A")} onClick={() => ajouterUnites(selectedCabine, p.unites)}>+ {p.unites} unités</button>
            ))}
          </div>

          <h4>📩 Envoyer un message à cette cabine</h4>
          <textarea style={input} value={msgDG} onChange={e => setMsgDG(e.target.value)} placeholder="Ex: Maintenance demain..." />
          <button style={bigBtn("#0F172A")} onClick={() => envoyerMessageCabine(selectedCabine.cabine_code)}>Envoyer au gérant</button>

          <h4>📕 Problèmes ({cabineProblemes.length}) - Lecture seule</h4>
          {cabineProblemes.map((p: any) => (
            <div key={p.id} style={card("#FEF2F2")}><b>Jeton N°{p.jeton}</b> - {p.nom_complet || "-"} - {p.telephone || "-"}<br />{p.description || ""}</div>
          ))}
          {cabineProblemes.length === 0 && <p>Aucun problème.</p>}
          <h4>Derniers dépôts (20) avec photos - Lecture seule</h4>
          {cabineDeposits.map((d: any) => (
            <div key={d.id} style={card("#F8FAFC")}>
              Jeton N°{d.jeton} • {d.type_objet} • {d.nom_client} • {d.statut} • {new Date(d.heure_depot).toLocaleString("fr-FR")}
              {d.photo1 && <img src={d.photo1} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
              {d.photo2 && <img src={d.photo2} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
            </div>
          ))}
          {cabineDeposits.length === 0 && <p>Aucun dépôt.</p>}
          <button style={smallBtn} onClick={() => setSelectedCabine(null)}>Fermer</button>
        </div>
      )}
    </div>
  );
}

const card = (bg: string): any => ({ background: bg, padding: "clamp(10px, 3vw, 12px)", borderRadius: 12, marginBottom: 8, cursor: "pointer", overflowWrap: "break-word" });
const input: any = { width: "100%", padding: "clamp(11px, 3vw, 12px)", borderRadius: 10, border: "1px solid #E2E8F0", margin: "6px 0 12px", boxSizing: "border-box", fontSize: 16 };
const bigBtn = (bg: string): any => ({ width: "100%", padding: "clamp(12px, 3.5vw, 14px)", borderRadius: 12, border: "none", background: bg, color: "#fff", fontWeight: 700, marginBottom: 8, cursor: "pointer", fontSize: "clamp(14px, 4vw, 16px)" });
const smallBtn: any = { padding: "10px 12px", borderRadius: 10, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer", fontSize: 14 };
