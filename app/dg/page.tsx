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
};

export default function DG() {
  const [pin, setPin] = useState("");
  const [unlock, setUnlock] = useState(false);
  const [cabines, setCabines] = useState<Cabine[]>([]);
  const [codes, setCodes] = useState<any[]>([]);
  const [depositsCount, setDepositsCount] = useState(0);
  const [filter, setFilter] = useState<"tous" | "essai" | "abonne" | "expire">("tous");
  const [searchCabine, setSearchCabine] = useState("");
  const [selectedCabine, setSelectedCabine] = useState<Cabine | null>(null);
  const [cabineDeposits, setCabineDeposits] = useState<any[]>([]);

  const loadAll = async () => {
    const { data: c } = await supabase.from("cabine_accounts").select("*").order("date_ouverture", { ascending: false });
    if (c) setCabines(c);
    const { data: co } = await supabase.from("cabine_codes").select("*").order("created_at", { ascending: false });
    if (co) setCodes(co);
    const { count } = await supabase.from("cabine_deposits").select("*", { count: "exact", head: true });
    setDepositsCount(count || 0);
  };

  useEffect(() => { if (unlock) loadAll(); }, [unlock]);

  const joursRestants = (cab: Cabine) => {
    if (cab.statut === "abonne" && cab.abonnement_fin) {
      return Math.max(0, Math.ceil((new Date(cab.abonnement_fin).getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
    }
    return Math.max(0, Math.ceil((new Date(cab.trial_end).getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
  };

  const getStatutReel = (cab: Cabine) => {
    if (cab.statut === "abonne") {
      if (cab.abonnement_fin && new Date(cab.abonnement_fin).getTime() < Date.now()) return "expire";
      return "abonne";
    }
    if (new Date(cab.trial_end).getTime() < Date.now()) return "expire";
    return "essai";
  };

  // Générer un code
  const genererCode = async (jours: number) => {
    const prix = jours === 7 ? 5000 : 15000;
    const code = `CAB${jours}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const { error } = await supabase.from("cabine_codes").insert({ code, duree_jours: jours, prix_fc: prix });
    if (error) return alert(error.message);
    alert(`Code généré : ${code} - ${jours} jours - ${prix} FC\nEnvoie ce code au gérant après paiement Mobile Money.`);
    loadAll();
  };

  const voirCabine = async (cab: Cabine) => {
    setSelectedCabine(cab);
    const { data } = await supabase.from("cabine_deposits").select("*").eq("cabine_code", cab.cabine_code).order("heure_depot", { ascending: false }).limit(20);
    if (data) setCabineDeposits(data);
  };

  const prolonger = async (cab: Cabine, jours: number) => {
    if (!confirm(`Prolonger ${cab.cabine_code} de ${jours} jours ?`)) return;
    await supabase.from("cabine_accounts").update({
      statut: "abonne",
      abonnement_fin: new Date(Date.now() + jours * 24 * 60 * 60 * 1000).toISOString()
    }).eq("cabine_code", cab.cabine_code);
    loadAll(); alert("Prolongé !");
  };

  const filtered = cabines.filter(c => {
    const reel = getStatutReel(c);
    if (filter !== "tous" && reel !== filter) return false;
    if (searchCabine && !c.cabine_code.toLowerCase().includes(searchCabine.toLowerCase())) return false;
    return true;
  });

  const nbEssai = cabines.filter(c => getStatutReel(c) === "essai").length;
  const nbAbonne = cabines.filter(c => getStatutReel(c) === "abonne").length;
  const nbExpire = cabines.filter(c => getStatutReel(c) === "expire").length;
  const revenu = codes.filter(c => c.statut === "utilise").reduce((s, c) => s + c.prix_fc, 0);
  // ÉCRAN PIN DG
  if (!unlock) {
    return (
      <div style={{ maxWidth: 400, margin: "40px auto", padding: 16, textAlign: "center" }}>
        <h1>⚡ Cabine Charge - DG</h1>
        <p style={{ fontSize: 13, color: "#64748B" }}>Espace DG - Seul toi peux voir toutes les cabines</p>
        <input style={input} type="password" value={pin} onChange={e => setPin(e.target.value)} placeholder="Code PIN DG - démo : 1234" />
        <button style={bigBtn("#0F172A")} onClick={() => { if (pin === "1234") setUnlock(true); else alert("PIN incorrect"); }}>🔓 ENTRER</button>
        <p style={{ fontSize: 12 }}>Change le PIN dans le code : remplace "1234" par ton vrai PIN. En production, mets-le dans Vercel : DG_PIN</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: 16, paddingBottom: 40 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>📊 DG - Cabine Charge</h1>
        <button style={smallBtn} onClick={loadAll}>🔄 Actualiser</button>
      </div>

      {/* STATS DG */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
        <div style={card("#fff")}><b style={{ fontSize: 22 }}>{cabines.length}</b><div>Cabines total</div></div>
        <div style={card("#DCFCE7")}><b style={{ fontSize: 22 }}>{nbEssai}</b><div>En essai 10j</div></div>
        <div style={card("#DBEAFE")}><b style={{ fontSize: 22 }}>{nbAbonne}</b><div>Abonnés payants</div></div>
        <div style={card("#FEE2E2")}><b style={{ fontSize: 22 }}>{nbExpire}</b><div>Expirés</div></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
        <div style={card("#FFFBEB")}><b>{depositsCount} dépôts</b><div>Toutes cabines confondues</div></div>
        <div style={card("#F0FDF4")}><b>{revenu.toLocaleString()} FC</b><div>Revenu codes utilisés</div></div>
      </div>

      {/* GÉNÉRER CODES */}
      <h2>🎟️ Générer un code d'activation</h2>
      <p style={{ fontSize: 13 }}>Le gérant paie en Mobile Money, tu lui envoies ce code, il le tape dans son app.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button style={bigBtn("#F97316")} onClick={() => genererCode(7)}>+ Code 7 jours - 5.000 FC</button>
        <button style={bigBtn("#16A34A")} onClick={() => genererCode(30)}>+ Code 30 jours - 15.000 FC</button>
      </div>
      <h3>Codes récents</h3>
      {codes.slice(0, 8).map(c => (
        <div key={c.id} style={card(c.statut === "utilise" ? "#F0FDF4" : "#fff")}>
          <b>{c.code}</b> • {c.duree_jours} jours • {c.prix_fc.toLocaleString()} FC • {c.statut === "utilise" ? `✅ Utilisé par ${c.utilise_par}` : "🟡 Disponible - à envoyer"}
        </div>
      ))}

      {/* LISTE CABINES */}
      <h2>🏪 Toutes les cabines</h2>
      <input style={input} value={searchCabine} onChange={e => setSearchCabine(e.target.value)} placeholder="Rechercher CAB-..." />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {(["tous", "essai", "abonne", "expire"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "8px 14px", borderRadius: 20, border: filter === f ? "2px solid #0F172A" : "1px solid #E2E8F0", background: filter === f ? "#0F172A" : "#fff", color: filter === f ? "#fff" : "#000" }}>
            {f === "tous" ? `Tous (${cabines.length})` : f === "essai" ? `Essai (${nbEssai})` : f === "abonne" ? `Abonnés (${nbAbonne})` : `Expirés (${nbExpire})`}
          </button>
        ))}
      </div>

      {filtered.map(cab => {
        const reel = getStatutReel(cab);
        const couleur = reel === "essai" ? "#DCFCE7" : reel === "abonne" ? "#DBEAFE" : "#FEE2E2";
        const label = reel === "essai" ? `🎁 Essai - ${joursRestants(cab)}j restants` : reel === "abonne" ? `✅ Abonné - ${joursRestants(cab)}j restants` : "⏰ Expiré";
        return (
          <div key={cab.cabine_code} onClick={() => voirCabine(cab)} style={card(couleur)}>
            <b>{cab.cabine_code}</b> • {cab.nom_cabine}<br />
            <span style={{ fontSize: 13 }}>Ouverture : {new Date(cab.date_ouverture).toLocaleDateString("fr-FR")} • {label}</span><br />
            <span style={{ fontSize: 12, color: "#475569" }}>Clique pour voir ses dépôts</span>
          </div>
        );
      })}
      {filtered.length === 0 && <p>Aucune cabine dans ce filtre.</p>}

      {/* DÉTAIL CABINE */}
      {selectedCabine && (
        <div style={{ background: "#fff", border: "2px solid #0F172A", borderRadius: 12, padding: 16, marginTop: 16 }}>
          <h3>📁 {selectedCabine.cabine_code} - Détail</h3>
          <p>Statut : <b>{getStatutReel(selectedCabine)}</b> • Jours restants : {joursRestants(selectedCabine)}</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button style={bigBtn("#16A34A")} onClick={() => prolonger(selectedCabine, 7)}>Prolonger 7j - 5.000 FC</button>
            <button style={bigBtn("#0F172A")} onClick={() => prolonger(selectedCabine, 30)}>Prolonger 30j - 15.000 FC</button>
          </div>
          <h4>Derniers dépôts (20)</h4>
          {cabineDeposits.map((d: any) => (
            <div key={d.id} style={card("#F8FAFC")}>Jeton N°{d.jeton} • {d.type_objet} • {d.nom_client} • {d.statut} • {new Date(d.heure_depot).toLocaleString("fr-FR")}</div>
          ))}
          {cabineDeposits.length === 0 && <p>Aucun dépôt pour cette cabine.</p>}
          <button style={smallBtn} onClick={() => setSelectedCabine(null)}>Fermer</button>
        </div>
      )}
    </div>
  );
}

const card = (bg: string): any => ({ background: bg, padding: 12, borderRadius: 12, marginBottom: 8, cursor: "pointer" });
const input: any = { width: "100%", padding: 12, borderRadius: 10, border: "1px solid #E2E8F0", margin: "6px 0 12px", boxSizing: "border-box" };
const bigBtn = (bg: string): any => ({ width: "100%", padding: 14, borderRadius: 12, border: "none", background: bg, color: "#fff", fontWeight: 700, marginBottom: 8, cursor: "pointer" };
const smallBtn: any = { padding: 10, borderRadius: 10, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer" };
