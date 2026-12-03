"use client";
import { useEffect, useState } from "react";
import { supabase, Deposit } from "../lib/supabase";

const TYPES = ["Téléphone", "Batterie", "Ventilo", "Ordinateur", "Powerbank", "Autre"];

// --- RESPONSIVE : 1 seul endroit pour gérer toutes les tailles ---
const WRAP: any = {
  width: "100%",
  maxWidth: "min(480px, 100%)",
  margin: "0 auto",
  padding: "clamp(10px, 3vw, 16px)",
  paddingBottom: "calc(92px + env(safe-area-inset-bottom))",
  boxSizing: "border-box",
};
const WRAP_BLOCKED: any = {
  width: "100%",
  maxWidth: "min(480px, 100%)",
  margin: "0 auto",
  padding: "clamp(10px, 3vw, 16px)",
  paddingBottom: "calc(20px + env(safe-area-inset-bottom))",
  boxSizing: "border-box",
};

export default function Home() {
  const [cabineCode, setCabineCode] = useState("CAB-001");
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [journal, setJournal] = useState<any[]>([]);
  const [tab, setTab] = useState<"accueil" | "depot" | "recherche" | "carnet" | "journal" | "compte">("accueil");
  const [nom, setNom] = useState("");
  const [jeton, setJeton] = useState("");
  const [typeObjet, setTypeObjet] = useState("Téléphone");
  const [prix, setPrix] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Deposit | null>(null);
  const [showProbleme, setShowProbleme] = useState(false);
  const [prob, setProb] = useState({ nom_complet: "", adresse: "", telephone: "", description: "" });
  const [photo1, setPhoto1] = useState<string>("");
  const [photo2, setPhoto2] = useState<string>("");
  const [photoFiles, setPhotoFiles] = useState<{ f1: File | null, f2: File | null }>({ f1: null, f2: null });
  const [codeActivation, setCodeActivation] = useState("");
  const [loading, setLoading] = useState(false);

  const [account, setAccount] = useState<any>(null);
  const [joursRestants, setJoursRestants] = useState(10);
  const [dateFinEssai, setDateFinEssai] = useState("");

  const checkTrial = async () => {
    let { data } = await supabase.from("cabine_accounts").select("*").eq("cabine_code", cabineCode).single();
    if (!data) {
      const { data: nouveau } = await supabase.from("cabine_accounts").insert({ cabine_code: cabineCode, nom_cabine: "Ma Cabine" }).select().single();
      data = nouveau;
    }
    if (data) {
      setAccount(data);
      setDateFinEssai(new Date(data.trial_end).toLocaleDateString("fr-FR"));
      const reste = Math.ceil((new Date(data.trial_end).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      setJoursRestants(Math.max(0, reste));
    }
  };

  const estBloque = account && joursRestants <= 0 && account.statut !== "abonne";
  // CORRECTION : si l'abonnement est expiré, il n'est plus considéré comme abonné
  const estAbonne = account?.statut === "abonne" && (!account?.abonnement_fin || new Date(account.abonnement_fin).getTime() > Date.now());

  const load = async () => {
    const { data } = await supabase.from("cabine_deposits").select("*").eq("cabine_code", cabineCode).order("heure_depot", { ascending: false });
    if (data) setDeposits(data);
    const { data: j } = await supabase.from("cabine_journal").select("*").eq("cabine_code", cabineCode).order("heure", { ascending: false }).limit(50);
    if (j) setJournal(j);
  };

  useEffect(() => { checkTrial(); load(); }, [cabineCode]);

  const enCharge = deposits.filter(d => d.statut === "en_charge").length;
  const retires = deposits.filter(d => d.statut === "retire").length;
  const problemes = deposits.filter(d => d.statut === "probleme").length;

  const argentJour = deposits.filter(d => {
    const today = new Date().toDateString();
    return new Date(d.heure_depot).toDateString() === today;
  }).reduce((s, d) => s + (d.prix || 0), 0);

  const handlePhoto = (e: any, num: 1 | 2) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const preview = URL.createObjectURL(file);
    if (num === 1) { setPhoto1(preview); setPhotoFiles(p => ({ ...p, f1: file })); }
    else { setPhoto2(preview); setPhotoFiles(p => ({ ...p, f2: file })); }
  };

  const uploadPhoto = async (file: File, jetonValue: string, num: number) => {
    const ext = file.name.split(".").pop() || "jpg";
    const fileName = `${cabineCode}_${jetonValue}_${num}_${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("cabine-photos").upload(fileName, file, { upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from("cabine-photos").getPublicUrl(fileName);
    return data.publicUrl;
  };

  const handleDepot = async () => {
    if (estBloque) return alert("⏰ Essai de 10 jours terminé. Active ton abonnement pour continuer.");
    if (!nom.trim() || !jeton.trim()) return alert("Nom + N° Jeton obligatoires");
    if (!photoFiles.f1 || !photoFiles.f2) return alert("📸 Prends les 2 photos de l'objet. C'est obligatoire pour la sécurité.");
    const doublon = deposits.find(d => d.jeton === jeton.trim() && d.statut === "en_charge");
    if (doublon) return alert(`Jeton N°${jeton} déjà en charge pour ${doublon.nom_client}. Choisis un autre jeton.`);
    setLoading(true);
    try {
      const url1 = await uploadPhoto(photoFiles.f1, jeton.trim(), 1);
      const url2 = await uploadPhoto(photoFiles.f2, jeton.trim(), 2);
      const { error } = await supabase.from("cabine_deposits").insert({
        cabine_code: cabineCode, nom_client: nom.trim(), jeton: jeton.trim(),
        type_objet: typeObjet, prix: Number(prix || 0), statut: "en_charge",
        photo1: url1, photo2: url2
      }).select().single();
      if (error) throw error;
      await supabase.from("cabine_journal").insert({ cabine_code: cabineCode, action: "depot", jeton: jeton.trim(), type_objet: typeObjet, nom_client: nom.trim() });
      setNom(""); setJeton(""); setPrix(""); setPhoto1(""); setPhoto2("");
      setPhotoFiles({ f1: null, f2: null });
      setTab("accueil"); load();
      alert("✅ Dépôt enregistré avec 2 photos !");
    } catch (e: any) { alert("Erreur upload : " + e.message); }
    setLoading(false);
  };

  const handleRetrait = async (d: Deposit) => {
    if (!confirm(`Confirmer retrait Jeton N°${d.jeton} - ${d.nom_client} ?`)) return;
    await supabase.from("cabine_deposits").update({ statut: "retire", heure_retrait: new Date().toISOString() }).eq("id", d.id);
    await supabase.from("cabine_journal").insert({ cabine_code: cabineCode, action: "retrait", jeton: d.jeton, type_objet: d.type_objet, nom_client: d.nom_client });
    setSelected(null); load();
  };

  const handleProbleme = async () => {
    if (!selected) return;
    await supabase.from("cabine_deposits").update({ statut: "probleme" }).eq("id", selected.id);
    await supabase.from("cabine_problemes").insert({ deposit_id: selected.id, cabine_code: cabineCode, jeton: selected.jeton, ...prob });
    await supabase.from("cabine_journal").insert({ cabine_code: cabineCode, action: "probleme", jeton: selected.jeton, type_objet: selected.type_objet, nom_client: selected.nom_client });
    setShowProbleme(false); setSelected(null); setProb({ nom_complet: "", adresse: "", telephone: "", description: "" }); load();
  };

  const activerAbonnement = async () => {
    const code = codeActivation.trim().toUpperCase();
    if (!code) return alert("Entre ton code d'activation");
    const { data: codeRow, error } = await supabase.from("cabine_codes").select("*").eq("code", code).eq("statut", "disponible").single();
    if (error || !codeRow) return alert("❌ Code invalide ou déjà utilisé. Vérifie le code que le DG t'a envoyé sur 【entity-WhatsApp¦canonical_name=WhatsApp】.");
    await supabase.from("cabine_codes").update({ statut: "utilise", utilise_par: cabineCode, utilise_le: new Date().toISOString() }).eq("id", codeRow.id);
    const jours = codeRow.duree_jours;
    // CORRECTION : si l'abonnement n'est pas encore fini, on ajoute les jours à la fin actuelle
    const base = account?.abonnement_fin && new Date(account.abonnement_fin).getTime() > Date.now() ? new Date(account.abonnement_fin).getTime() : Date.now();
    await supabase.from("cabine_accounts").update({ statut: "abonne", abonnement_fin: new Date(base + jours * 24 * 60 * 60 * 1000).toISOString() }).eq("cabine_code", cabineCode);
    alert(`✅ Abonnement ${jours} jours activé !`);
    setCodeActivation(""); checkTrial();
  };

  const filtered = deposits.filter(d => search === "" || d.jeton.includes(search));
  const lampe = (s: string) => s === "en_charge" ? "🟠 En charge" : s === "retire" ? "🟢 Retiré" : "🔴 Problème";
    if (estBloque && tab !== "compte") {
    return (
      <div style={WRAP_BLOCKED}>
        <h1 style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>⚡ Cabine Charge</h1>
        <div style={{ background: "#FEF2F2", padding: "clamp(12px, 4vw, 16px)", borderRadius: 12, textAlign: "center" }}>
          <h2>⏰ Essai terminé</h2>
          <p>Ton essai de 10 jours est fini.<br />Fin le {dateFinEssai}</p>
          <p style={{ fontSize: 13 }}>Tu peux toujours voir tes objets, mais tu ne peux plus ajouter de dépôt.</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginTop: 12 }}>
          <div style={card("#FFF7ED")}><b>5.000 FC</b><div>7 jours</div><div style={{ fontSize: 12 }}>714 FC / jour</div></div>
          <div style={card("#F0FDF4")}><b>15.000 FC</b><div>30 jours</div><div style={{ fontSize: 12 }}>500 FC / jour -30%</div></div>
        </div>
        <label style={{ marginTop: 12, display: "block" }}>Code d'activation après paiement</label>
        <input style={input} value={codeActivation} onChange={e => setCodeActivation(e.target.value)} placeholder="Entre le code reçu sur WhatsApp" />
        <button style={bigBtn("#16A34A")} onClick={activerAbonnement}>✅ ACTIVER MON ABONNEMENT</button>
        <p style={{ fontSize: 12, textAlign: "center" }}>Paiement : Orange Money / Airtel Money / M-Pesa</p>
        <button style={smallBtn} onClick={() => setTab("compte")}>Voir mes objets en lecture seule</button>
      </div>
    );
  }

  return (
    <div style={WRAP}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: "clamp(20px, 5vw, 22px)", margin: 0 }}>⚡ Cabine Charge</h1>
        <span style={{ fontSize: 12, background: "#DCFCE7", padding: "4px 8px", borderRadius: 20, whiteSpace: "nowrap" }}>● En ligne</span>
      </div>

      {estAbonne ? (
        <div style={{ background: "#DCFCE7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>✅ Abonné - Fin : {account?.abonnement_fin ? new Date(account.abonnement_fin).toLocaleDateString("fr-FR") : ""}</div>
      ) : (
        <div style={{ background: joursRestants <= 1 ? "#FEE2E2" : joursRestants <= 2 ? "#FEF3C7" : "#DCFCE7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
          🎁 <b>Essai gratuit : Il te reste {joursRestants} jours sur 10</b> - Fin le {dateFinEssai}
          <div style={{ background: "#fff", height: 6, borderRadius: 99, marginTop: 6, overflow: "hidden" }}>
            <div style={{ width: `${(joursRestants / 10) * 100}%`, height: "100%", background: joursRestants <= 2 ? "#DC2626" : "#16A34A" }} />
          </div>
          <div style={{ marginTop: 6 }}>Cabine : <b>{cabineCode}</b> • <b>5.000 FC / 7j</b> • <b>15.000 FC / 30j</b></div>
        </div>
      )}

      {/* STATS : 3 colonnes sur téléphone normal, auto sur petit écran */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "clamp(6px, 2vw, 8px)", marginTop: 12 }}>
        <div style={card("#FFF7ED")}><b style={{ fontSize: "clamp(18px, 5vw, 20px)" }}>{enCharge}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>En charge</div></div>
        <div style={card("#F0FDF4")}><b style={{ fontSize: "clamp(18px, 5vw, 20px)" }}>{retires}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Retirés</div></div>
        <div style={card("#FEF2F2")}><b style={{ fontSize: "clamp(18px, 5vw, 20px)" }}>{problemes}</b><div style={{ fontSize: "clamp(11px, 3vw, 13px)" }}>Problèmes</div></div>
      </div>
      <div style={{ ...card("#fff"), marginTop: 8, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><span>💰 Argent du jour</span><b>{argentJour.toLocaleString()} FC</b></div>

      {tab === "accueil" && (
        <div>
          <h3>Actions rapides</h3>
          <button style={bigBtn("#F97316")} onClick={() => setTab("depot")}>+ Nouveau dépôt</button>
          <button style={bigBtn("#0F172A")} onClick={() => setTab("recherche")}>🔍 Rechercher un jeton</button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginTop: 8 }}>
            <button style={smallBtn} onClick={() => setTab("carnet")}>📕 Carnet ({problemes})</button>
            <button style={smallBtn} onClick={() => setTab("journal")}>📓 Journal</button>
          </div>
          <h3>En charge maintenant</h3>
          {deposits.filter(d => d.statut === "en_charge").slice(0, 5).map(d => (
            <div key={d.id} onClick={() => setSelected(d)} style={card("#fff")}>
              <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}<div>{lampe(d.statut)}</div>
              {d.photo1 && <img src={d.photo1} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
            </div>
          ))}
        </div>
      )}

      {tab === "depot" && (
        <div>
          <h2>Nouveau dépôt</h2>
          <label>Nom du client *</label><input style={input} value={nom} onChange={e => setNom(e.target.value)} placeholder="Ex: Jean" />
          <label>N° Jeton (papier) *</label><input style={input} value={jeton} onChange={e => setJeton(e.target.value)} placeholder="Ex: 045" inputMode="numeric" />
          <label>Type d'objet</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {TYPES.map(t => <button key={t} onClick={() => setTypeObjet(t)} style={{ padding: "10px 14px", borderRadius: 20, border: typeObjet === t ? "2px solid #F97316" : "1px solid #E2E8F0", background: typeObjet === t ? "#FFF7ED" : "#fff" }}>{t}</button>)}
          </div>
          <label style={{ marginTop: 12, display: "block" }}>Prix (FC) - optionnel</label><input style={input} value={prix} onChange={e => setPrix(e.target.value)} placeholder="Ex: 1000" inputMode="numeric" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
            <label style={card("#FFF7ED")}>📸 Photo 1 *<input type="file" accept="image/*" capture="environment" onChange={e => handlePhoto(e, 1)} style={{ width: "100%" }} />{photo1 && <img src={photo1} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}</label>
            <label style={card("#FFF7ED")}>📸 Photo 2 *<input type="file" accept="image/*" capture="environment" onChange={e => handlePhoto(e, 2)} style={{ width: "100%" }} />{photo2 && <img src={photo2} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}</label>
          </div>
          <p style={{ fontSize: 12, color: "#64748B" }}>Heure de dépôt : automatique - {new Date().toLocaleTimeString("fr-FR")}</p>
          <button style={bigBtn("#16A34A")} onClick={handleDepot} disabled={loading}>{loading ? "Upload des photos..." : "✅ ENREGISTRER LE DÉPÔT"}</button>
        </div>
      )}

      {tab === "recherche" && (
        <div>
          <h2>Rechercher par jeton</h2>
          <input style={{ ...input, fontSize: "clamp(18px, 6vw, 22px)", textAlign: "center" }} value={search} onChange={e => setSearch(e.target.value)} placeholder="Tape N° Jeton" inputMode="numeric" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "clamp(6px, 2vw, 8px)" }}>
            {["1","2","3","4","5","6","7","8","9","C","0","⌫"].map(n => (
              <button key={n} style={numBtn} onClick={() => { if (n === "C") setSearch(""); else if (n === "⌫") setSearch(s => s.slice(0, -1)); else setSearch(s => s + n); }}>{n}</button>
            ))}
          </div>
          {filtered.map(d => (
            <div key={d.id} onClick={() => setSelected(d)} style={card("#fff")}>
              <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}<div>{lampe(d.statut)} • {new Date(d.heure_depot).toLocaleTimeString("fr-FR")}</div>
              {d.photo1 && <img src={d.photo1} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
            </div>
          ))}
          {search && filtered.length === 0 && <p>Aucun objet avec ce jeton.</p>}
        </div>
      )}

      {tab === "carnet" && (
        <div><h2>📕 Carnet de problème</h2>
          {deposits.filter(d => d.statut === "probleme").map(d => (
            <div key={d.id} style={card("#FEF2F2")}><b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}<div>🔴 Problème - Voir réclamation dans Supabase</div></div>
          ))}
          {problemes === 0 && <p>Aucun problème pour le moment.</p>}
        </div>
      )}

      {tab === "journal" && (
        <div><h2>📓 Journal du jour</h2>
          {journal.map((j: any) => (
            <div key={j.id} style={card("#fff")}>{new Date(j.heure).toLocaleTimeString("fr-FR")} - <b>{j.action}</b> - Jeton N°{j.jeton} - {j.type_objet} - {j.nom_client}</div>
          ))}
        </div>
      )}

      {tab === "compte" && (
        <div><h2>Mon compte</h2>
          <div style={card("#fff")}>Cabine : <b>{cabineCode}</b><br />Ouverture : {account ? new Date(account.date_ouverture).toLocaleDateString("fr-FR") : "-"}<br />Fin essai : {dateFinEssai}<br />Statut : <b>{estAbonne ? "Abonné ✅" : estBloque ? "Expiré ⏰" : `Essai - ${joursRestants} jours restants`}</b></div>
          <label>Code d'activation</label><input style={input} value={codeActivation} onChange={e => setCodeActivation(e.target.value)} placeholder="Entre le code reçu sur WhatsApp" />
          <button style={bigBtn("#16A34A")} onClick={activerAbonnement}>Activer</button>
          <p style={{ fontSize: 12 }}>Données conservées +3 mois. Aucune suppression manuelle.</p>
        </div>
      )}

      {selected && (
        <div style={modal}>
          <div style={modalBox}>
            <h3>Jeton N°{selected.jeton}</h3>
            {selected.photo1 && <img src={selected.photo1} alt="" style={{ width: "100%", borderRadius: 10, aspectRatio: "4/3", objectFit: "cover" }} />}
            {selected.photo2 && <img src={selected.photo2} alt="" style={{ width: "100%", borderRadius: 10, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
            <p>{selected.type_objet} • {selected.nom_client}<br />{lampe(selected.statut)}<br />Dépôt : {new Date(selected.heure_depot).toLocaleString("fr-FR")}</p>
            {!showProbleme ? (
              <>
                <button style={bigBtn("#16A34A")} onClick={() => handleRetrait(selected)}>✅ RETIRER - Confirmer</button>
                <button style={bigBtn("#DC2626")} onClick={() => setShowProbleme(true)}>⚠️ PROBLÈME - Envoyer au carnet</button>
                <button style={smallBtn} onClick={() => setSelected(null)}>Fermer</button>
              </>
            ) : (
              <>
                <input style={input} placeholder="Nom complet" value={prob.nom_complet} onChange={e => setProb({ ...prob, nom_complet: e.target.value })} />
                <input style={input} placeholder="Adresse" value={prob.adresse} onChange={e => setProb({ ...prob, adresse: e.target.value })} />
                <input style={input} placeholder="N° Téléphone" value={prob.telephone} onChange={e => setProb({ ...prob, telephone: e.target.value })} />
                <textarea style={input} placeholder="Description du problème" value={prob.description} onChange={e => setProb({ ...prob, description: e.target.value })} />
                <button style={bigBtn("#DC2626")} onClick={handleProbleme}>Envoyer au carnet de problème</button>
                <button style={smallBtn} onClick={() => setShowProbleme(false)}>Retour</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* BARRE DU BAS : centrée sur tous les écrans + safe-area iPhone */}
      <div style={{ position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: "min(480px, 100%)", background: "#fff", borderTop: "1px solid #E2E8F0", display: "flex", paddingBottom: "env(safe-area-inset-bottom)", zIndex: 40 }}>
        <button style={navBtn} onClick={() => setTab("accueil")}>🏠<br />Accueil</button>
        <button style={navBtn} onClick={() => setTab("depot")}>➕<br />Dépôt</button>
        <button style={navBtn} onClick={() => setTab("recherche")}>🔍<br />Recherche</button>
        <button style={navBtn} onClick={() => setTab("journal")}>📓<br />Journal</button>
        <button style={navBtn} onClick={() => setTab("compte")}>👤<br />Compte</button>
      </div>
    </div>
  );
}

const card = (bg: string): any => ({ background: bg, padding: "clamp(10px, 3vw, 12px)", borderRadius: 12, marginBottom: 8, cursor: "pointer", overflowWrap: "break-word" });
const input: any = { width: "100%", padding: "clamp(11px, 3vw, 12px)", borderRadius: 10, border: "1px solid #E2E8F0", margin: "6px 0 12px", boxSizing: "border-box", fontSize: 16 };
const bigBtn = (bg: string): any => ({ width: "100%", padding: "clamp(12px, 3.5vw, 14px)", borderRadius: 12, border: "none", background: bg, color: "#fff", fontWeight: 700, marginBottom: 8, cursor: "pointer", fontSize: "clamp(14px, 4vw, 16px)" });
const smallBtn: any = { padding: 12, borderRadius: 12, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer", width: "100%", fontSize: 15 };
const numBtn: any = { padding: "clamp(12px, 4vw, 16px)", fontSize: "clamp(18px, 5vw, 20px)", borderRadius: 12, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer" };
const navBtn: any = { flex: 1, padding: "10px 2px", border: "none", background: "#fff", cursor: "pointer", fontSize: "clamp(10px, 3vw, 12px)", minWidth: 0 };
const modal: any = { position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 50, paddingBottom: "env(safe-area-inset-bottom)" };
const modalBox: any = { background: "#fff", width: "100%", maxWidth: "min(480px, 100%)", padding: "clamp(12px, 4vw, 16px)", borderRadius: "20px 20px 0 0", maxHeight: "90vh", overflowY: "auto", paddingBottom: "calc(16px + env(safe-area-inset-bottom))" };
