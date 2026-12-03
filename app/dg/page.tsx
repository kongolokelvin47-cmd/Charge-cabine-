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

// --- RESPONSIVE : 1 seul endroit ---
const WRAP: any = {
  width: "100%",
  maxWidth: "min(900px, 100%)",
  margin: "0 auto",
  padding: "clamp(10px, 3vw, 16px)",
  paddingBottom: "calc(40px + env(safe-area-inset-bottom))",
  boxSizing: "border-box",
};
const WRAP_LOGIN: any = {
  width: "100%",
  maxWidth: "min(400px, 100%)",
  margin: "clamp(20px, 10vh, 40px) auto",
  padding: "clamp(12px, 4vw, 16px)",
  textAlign: "center",
  boxSizing: "border-box",
};

export default function DG() {
  const [pin, setPin] = useState("");
  const [unlock, setUnlock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cabines, setCabines] = useState<Cabine[]>([]);
  const [codes, setCodes] = useState<any[]>([]);
  const [depositsCount, setDepositsCount] = useState(0);
  const [filter, setFilter] = useState<"tous" | "essai" | "abonne" | "expire">("tous");
  const [searchCabine, setSearchCabine] = useState("");
  const [selectedCabine, setSelectedCabine] = useState<Cabine | null>(null);
  const [cabineDeposits, setCabineDeposits] = useState<any[]>([]);
  const [cabineProblemes, setCabineProblemes] = useState<any[]>([]);
  const [copied, setCopied] = useState("");

  const loadAll = async () => {
    setLoading(true);
    const { data: c } = await supabase.from("cabine_accounts").select("*").order("date_ouverture", { ascending: false });
    if (c) setCabines(c);
    const { data: co } = await supabase.from("cabine_codes").select("*").order("created_at", { ascending: false });
    if (co) setCodes(co);
    const { count } = await supabase.from("cabine_deposits").select("*", { count: "exact", head: true });
    setDepositsCount(count || 0);
    setLoading(false);
  };

  useEffect(() => { if (unlock) loadAll(); }, [unlock]);

  const loginDG = async () => {
    const res = await fetch("/api/dg-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
    if (res.ok) setUnlock(true);
    else alert("PIN incorrect");
  };

  const joursRestants = (cab: Cabine) => {
    if (cab.statut === "abonne" && cab.abonnement_fin) {
      return Math.max(0, Math.ceil((new Date(cab.abonnement_fin).getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
    }
    if (cab.statut === "abonne" && !cab.abonnement_fin) return 999;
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

  const genererCode = async (jours: number) => {
    const prix = jours === 7 ? 5000 : 15000;
    const code = `CAB${jours}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const { error } = await supabase.from("cabine_codes").insert({ code, duree_jours: jours, prix_fc: prix });
    if (error) return alert("Erreur : réessaie, code déjà existant");
    alert(`Code généré : ${code}`);
    loadAll();
  };

  const copierCode = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(""), 2000); }
    catch { alert(code); }
  };

  const voirCabine = async (cab: Cabine) => {
    setSelectedCabine(cab);
    const { data } = await supabase.from("cabine_deposits").select("*").eq("cabine_code", cab.cabine_code).order("heure_depot", { ascending: false }).limit(20);
    if (data) setCabineDeposits(data);
    const { data: p } = await supabase.from("cabine_problemes").select("*").eq("cabine_code", cab.cabine_code).order("created_at", { ascending: false }).limit(10);
    if (p) setCabineProblemes(p);
  };

  const prolonger = async (cab: Cabine, jours: number) => {
    if (!confirm(`Prolonger ${cab.cabine_code} de ${jours} jours ?\nÇa s'ajoute à ses jours restants, il ne perd rien.`)) return;
    const base = cab.abonnement_fin && new Date(cab.abonnement_fin).getTime() > Date.now()
      ? new Date(cab.abonnement_fin).getTime()
      : Date.now();
    const nouvelleFin = new Date(base + jours * 24 * 60 * 60 * 1000).toISOString();
    await supabase.from("cabine_accounts").update({ statut: "abonne", abonnement_fin: nouvelleFin }).eq("cabine_code", cab.cabine_code);
    loadAll();
    if (selectedCabine?.cabine_code === cab.cabine_code) {
      setSelectedCabine({ ...cab, statut: "abonne", abonnement_fin: nouvelleFin });
    }
    alert(`Prolongé ! Nouvelle fin : ${new Date(nouvelleFin).toLocaleDateString("fr-FR")}`);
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
  const revenu = codes.filter(c => c.statut === "utilise").reduce((s, c) => s + (c.prix_fc || 0), 0);
    if (!unlock) {
    return (
      <div style={WRAP_LOGIN}>
        <h1 style={{ fontSize: "clamp(20px, 6vw, 26px)" }}>⚡ Cabine Charge - DG</h1>
        <p style={{ fontSize: 13, color: "#64748B" }}>Espace DG - Vérifié par serveur, PIN jamais dans le code</p>
        <input style={input} type="password" value={pin} onChange={e => setPin(e.target.value)} placeholder="Code PIN DG" onKeyDown={e => e.key === "Enter" && loginDG()} />
        <button style={bigBtn("#0F172A")} onClick={loginDG}>🔓 ENTRER</button>
      </div>
    );
  }

  return (
    <div style={WRAP}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: "clamp(20px, 5vw, 28px)", margin: 0 }}>📊 DG - Cabine Charge</h1>
        <button style={{ ...smallBtn, width: "auto", whiteSpace: "nowrap" }} onClick={loadAll}>{loading ? "Chargement..." : "🔄 Actualiser"}</button>
      </div>

      {/* STATS : 2 colonnes sur téléphone, 4 sur PC */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "clamp(6px, 2vw, 8px)", marginTop: 12 }}>
        <div style={card("#fff")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{cabines.length}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Cabines total</div></div>
        <div style={card("#DCFCE7")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{nbEssai}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>En essai 10j</div></div>
        <div style={card("#DBEAFE")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{nbAbonne}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Abonnés</div></div>
        <div style={card("#FEE2E2")}><b style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>{nbExpire}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Expirés</div></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8, marginTop: 8 }}>
        <div style={card("#FFFBEB")}><b>{depositsCount} dépôts</b><div>Toutes cabines</div></div>
        <div style={card("#F0FDF4")}><b>{revenu.toLocaleString()} FC</b><div>Revenu codes utilisés</div></div>
      </div>

      <h2 style={{ fontSize: "clamp(17px, 4.5vw, 20px)" }}>🎟️ Générer un code d'activation</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
        <button style={bigBtn("#F97316")} onClick={() => genererCode(7)}>+ Code 7 jours - 5.000 FC</button>
        <button style={bigBtn("#16A34A")} onClick={() => genererCode(30)}>+ Code 30 jours - 15.000 FC</button>
      </div>

      <h3>Codes récents</h3>
      {codes.slice(0, 10).map(c => (
        <div key={c.id} style={card(c.statut === "utilise" ? "#F0FDF4" : "#fff")}>
          <b style={{ overflowWrap: "anywhere" }}>{c.code}</b> • {c.duree_jours} jours • {c.prix_fc?.toLocaleString()} FC • {c.statut === "utilise" ? `✅ Utilisé par ${c.utilise_par}` : "🟡 Disponible"}
          {c.statut !== "utilise" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 6, marginTop: 6 }}>
              <button style={smallBtn} onClick={() => copierCode(c.code)}>{copied === c.code ? "✅ Copié !" : "📋 Copier"}</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`Ton code Cabine Charge : ${c.code} - ${c.duree_jours} jours - ${c.prix_fc} FC. Entre-le dans l'app > Mon compte > Activer.`)}`} target="_blank" style={{ ...smallBtn, textDecoration: "none", color: "#000", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center" }}>💬 WhatsApp</a>
            </div>
          )}
        </div>
      ))}

      <h2 style={{ fontSize: "clamp(17px, 4.5vw, 20px)" }}>🏪 Toutes les cabines</h2>
      <input style={input} value={searchCabine} onChange={e => setSearchCabine(e.target.value)} placeholder="Rechercher CAB-001 ou nom de cabine..." />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {(["tous", "essai", "abonne", "expire"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "8px 14px", borderRadius: 20, border: filter === f ? "2px solid #0F172A" : "1px solid #E2E8F0", background: filter === f ? "#0F172A" : "#fff", color: filter === f ? "#fff" : "#000", fontSize: "clamp(12px, 3.5vw, 14px)" }}>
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
            <span style={{ fontSize: 12, color: "#475569" }}>Clique pour voir dépôts + photos + problèmes</span>
          </div>
        );
      })}
      {filtered.length === 0 && <p>Aucune cabine dans ce filtre.</p>}

      {selectedCabine && (
        <div style={{ background: "#fff", border: "2px solid #0F172A", borderRadius: 12, padding: "clamp(12px, 4vw, 16px)", marginTop: 16 }}>
          <h3 style={{ fontSize: "clamp(16px, 4.5vw, 19px)", overflowWrap: "anywhere" }}>📁 {selectedCabine.cabine_code} - {selectedCabine.nom_cabine}</h3>
          <p>Statut : <b>{getStatutReel(selectedCabine)}</b> • Jours restants : {joursRestants(selectedCabine)}<br />
          Fin essai : {new Date(selectedCabine.trial_end).toLocaleDateString("fr-FR")} • Fin abo : {selectedCabine.abonnement_fin ? new Date(selectedCabine.abonnement_fin).toLocaleDateString("fr-FR") : "-"}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
            <button style={bigBtn("#16A34A")} onClick={() => prolonger(selectedCabine, 7)}>Prolonger 7j - 5.000 FC</button>
            <button style={bigBtn("#0F172A")} onClick={() => prolonger(selectedCabine, 30)}>Prolonger 30j - 15.000 FC</button>
          </div>
          <p style={{ fontSize: 12, color: "#64748B" }}>La prolongation s'ajoute aux jours restants, le gérant ne perd rien.</p>
          <h4>📕 Problèmes ({cabineProblemes.length})</h4>
          {cabineProblemes.map((p: any) => (
            <div key={p.id} style={card("#FEF2F2")}><b>Jeton N°{p.jeton}</b> - {p.nom_complet || "-"} - {p.telephone || "-"}<br />{p.description || ""}</div>
          ))}
          {cabineProblemes.length === 0 && <p>Aucun problème.</p>}
          <h4>Derniers dépôts (20) avec photos</h4>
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
