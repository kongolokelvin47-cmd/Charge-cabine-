"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase, Deposit } from "../lib/supabase";

const TYPES = ["Téléphone", "Batterie", "Ventilo", "Ordinateur", "Powerbank", "Autre"];
const PACKS = [
  { unites: 50, prix: 5000 },
  { unites: 100, prix: 10000 },
  { unites: 150, prix: 15000 },
  { unites: 200, prix: 20000 },
  { unites: 300, prix: 30000 },
];
const NUMERO_DG = "0825888889";
const CODE_ACCES_DG = "DG2026";
const BUCKET_NAME = "cabine-charge-photos";

type ObjetForm = {
  id: number;
  jeton: string;
  typeObjet: string;
  prix: string;
  photo1: string;
  photo2: string;
  f1: File | null;
  f2: File | null;
};

const newObjet = (id: number): ObjetForm => ({
  id,
  jeton: "",
  typeObjet: "Téléphone",
  prix: "",
  photo1: "",
  photo2: "",
  f1: null,
  f2: null,
});

const WRAP: any = {
  width: "100%",
  maxWidth: "min(480px, 100%)",
  margin: "0 auto",
  padding: "clamp(10px, 3vw, 16px)",
  paddingBottom: "calc(92px + env(safe-area-inset-bottom))",
  boxSizing: "border-box",
};

// Compression légère/rapide (max 640px, qualité 0.50) pour garder l'app fluide et économiser les 50 Mo
const compressImage = (file: File, maxWidth = 640, quality = 0.5): Promise<File> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const tempUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(tempUrl);
      let { width, height } = img;

      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        blob => {
          if (!blob) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^/.]+$/, "") || "photo";
          const compressedFile = new File([blob], `${baseName}.jpg`, {
            type: "image/jpeg",
            lastModified: Date.now(),
          });
          resolve(compressedFile.size < file.size ? compressedFile : file);
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error("Impossible de lire la photo sélectionnée."));
    };

    img.src = tempUrl;
  });
};

export default function Home() {
  // Écran de connexion : "login" | "cabine" | "dg"
  const [ecran, setEcran] = useState<"login" | "cabine" | "dg">("login");
  const [roleLogin, setRoleLogin] = useState<"cabine" | "dg">("cabine");
  const [loginCode, setLoginCode] = useState("CAB-001");
  const [loginPin, setLoginPin] = useState("");
  const [loginError, setLoginError] = useState("");

  const [cabineCode, setCabineCode] = useState("CAB-001");
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [journal, setJournal] = useState<any[]>([]);
  const [problemesDetails, setProblemesDetails] = useState<any[]>([]);
  const [tab, setTab] = useState<"accueil" | "depot" | "recherche" | "carnet" | "journal" | "compte" | "notifs">("accueil");
  const [nom, setNom] = useState("");
  const [objets, setObjets] = useState<ObjetForm[]>([newObjet(1)]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Deposit | null>(null);
  const [showProbleme, setShowProbleme] = useState(false);
  const [prob, setProb] = useState({ nom_complet: "", adresse: "", telephone: "", description: "" });
  const [codeActivation, setCodeActivation] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState("");

  // États Bureau DG
  const [dgCabines, setDgCabines] = useState<any[]>([]);
  const [dgPaiements, setDgPaiements] = useState<any[]>([]);
  const [dgLoading, setDgLoading] = useState(false);

  const [account, setAccount] = useState<any>(null);
  const [joursEssaiRestants, setJoursEssaiRestants] = useState(5);
  const [dateFinEssai, setDateFinEssai] = useState("");
  const unitesRestantes = account?.unites_restantes ?? 10;
  const unitesTotales = account?.unites_totales || 10;
  const pctConsomme = unitesTotales > 0 ? Math.round(((unitesTotales - unitesRestantes) / unitesTotales) * 100) : 0;
  const essaiExpire = account && joursEssaiRestants <= 0 && !account?.a_achete;
  const estBloque = account && (unitesRestantes <= 0 || essaiExpire);
  const estSuspendu = account?.statut === "suspendu";

  const [nomCabine, setNomCabine] = useState("");
  const [editNomCabine, setEditNomCabine] = useState(false);

  const [notifs, setNotifs] = useState<any[]>([]);
  const nbNonLues = notifs.filter(n => !n.lu).length;

  const [packChoisi, setPackChoisi] = useState<{ unites: number; prix: number } | null>(null);
  const [numeroPayeur, setNumeroPayeur] = useState("");
  const [refTransaction, setRefTransaction] = useState("");
  const [paiementEnvoye, setPaiementEnvoye] = useState(false);

  const checkAccount = useCallback(async (codeOverride?: string) => {
    const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
    let { data } = await supabase.from("cabine_accounts").select("*").eq("cabine_code", targetCode).single();
    if (!data) {
      const { data: nouveau } = await supabase
        .from("cabine_accounts")
        .insert({ cabine_code: targetCode, nom_cabine: "Ma Cabine", unites_restantes: 10, unites_totales: 10 })
        .select()
        .single();
      data = nouveau;
    }
    if (data) {
      setAccount(data);
      setNomCabine(data.nom_cabine || "Ma Cabine");
      const fin = data.trial_end
        ? new Date(data.trial_end)
        : new Date(new Date(data.created_at || Date.now()).getTime() + 5 * 24 * 60 * 60 * 1000);
      setDateFinEssai(fin.toLocaleDateString("fr-FR"));
      setJoursEssaiRestants(Math.max(0, Math.ceil((fin.getTime() - Date.now()) / (1000 * 60 * 60 * 24))));
    }
  }, [cabineCode]);

  const loadDeposits = useCallback(async (codeOverride?: string) => {
    const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
    const { data } = await supabase
      .from("cabine_deposits")
      .select("id, cabine_code, nom_client, jeton, type_objet, prix, statut, photo1, photo2, heure_depot, heure_retrait, groupe_id")
      .eq("cabine_code", targetCode)
      .order("heure_depot", { ascending: false })
      .limit(100);
    if (data) setDeposits(data as Deposit[]);
  }, [cabineCode]);

  const loadJournal = useCallback(async (codeOverride?: string) => {
    const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
    const { data: j } = await supabase
      .from("cabine_journal")
      .select("*")
      .eq("cabine_code", targetCode)
      .order("heure", { ascending: false })
      .limit(50);
    if (j) setJournal(j);
  }, [cabineCode]);

  const loadCarnetDetails = useCallback(async (codeOverride?: string) => {
    const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
    const { data: p } = await supabase
      .from("cabine_problemes")
      .select("*")
      .eq("cabine_code", targetCode)
      .order("id", { ascending: false })
      .limit(100);
    if (p) setProblemesDetails(p);
  }, [cabineCode]);

  const loadNotifs = useCallback(async (codeOverride?: string) => {
    const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
    const { data } = await supabase
      .from("cabine_notifications")
      .select("*")
      .eq("cabine_code", targetCode)
      .order("created_at", { ascending: false })
      .limit(30);
    if (data) setNotifs(data);
  }, [cabineCode]);

  const envoyerNotif = async (titre: string, message: string, type: string) => {
    await supabase.from("cabine_notifications").insert({ cabine_code: cabineCode, titre, message, type });
    await loadNotifs();
  };

  // Nettoyage serveur déclenché UNE SEULE FOIS au montage de la cabine (jamais à chaque clic)
  useEffect(() => {
    if (ecran !== "cabine") return;
    let actif = true;
    (async () => {
      await supabase.rpc("executer_nettoyage_cabine");
      if (!actif) return;
      await Promise.all([checkAccount(cabineCode), loadDeposits(cabineCode), loadNotifs(cabineCode)]);
    })();
    return () => {
      actif = false;
    };
  }, [ecran, cabineCode, checkAccount, loadDeposits, loadNotifs]);

  // Chargement léger uniquement de l'onglet sélectionné
  useEffect(() => {
    if (ecran !== "cabine") return;
    if (tab === "journal") loadJournal(cabineCode);
    if (tab === "carnet") {
      loadDeposits(cabineCode);
      loadCarnetDetails(cabineCode);
    }
    if (tab === "notifs") loadNotifs(cabineCode);
  }, [tab, ecran, cabineCode, loadJournal, loadDeposits, loadCarnetDetails, loadNotifs]);

  useEffect(() => {
    if (!account || notifs.length === 0) return;
    if (pctConsomme >= 90 && pctConsomme < 100 && !notifs.some(n => n.titre === "⚠️ 90% consommé")) {
      envoyerNotif("⚠️ 90% consommé", `Tu as consommé 90% de tes unités. Il ne te reste que ${unitesRestantes} unités. Achète un pack pour ne pas être bloqué.`, "alerte");
    }
    if (pctConsomme >= 80 && pctConsomme < 90 && !notifs.some(n => n.titre === "Attention 80%")) {
      envoyerNotif("Attention 80%", `Tu as consommé 80% de tes unités. Il te reste ${unitesRestantes} unités.`, "alerte");
    }
    if (pctConsomme >= 50 && pctConsomme < 80 && !notifs.some(n => n.titre === "📊 50% consommé")) {
      envoyerNotif("📊 50% consommé", `Tu as consommé la moitié de tes unités. Il te reste ${unitesRestantes} unités.`, "info");
    }
  }, [pctConsomme, account]);

  const chargerBureauDG = async () => {
    setDgLoading(true);
    try {
      const [{ data: cData }, { data: pData }] = await Promise.all([
        supabase.from("cabine_accounts").select("*").order("cabine_code", { ascending: true }),
        supabase.from("cabine_paiements").select("*").order("created_at", { ascending: false }).limit(50),
      ]);
      if (cData) setDgCabines(cData);
      if (pData) setDgPaiements(pData);
    } finally {
      setDgLoading(false);
    }
  };

  const handleConnexion = async (e: any) => {
    e.preventDefault();
    setLoginError("");
    if (roleLogin === "dg") {
      if (loginPin.trim() !== CODE_ACCES_DG) {
        setLoginError("Code d'accès DG incorrect.");
        return;
      }
      setEcran("dg");
      await chargerBureauDG();
      return;
    }

    const codeClean = loginCode.trim().toUpperCase();
    if (!codeClean) {
      setLoginError("Entre le code de la cabine (ex: CAB-001).");
      return;
    }
    setCabineCode(codeClean);
    setTab("accueil");
    setEcran("cabine");
  };

  const dgValiderPaiement = async (p: any) => {
    const { data: cab } = await supabase.from("cabine_accounts").select("*").eq("cabine_code", p.cabine_code).single();
    if (!cab) return alert("Cabine introuvable");
    const ajout = Number(p.pack_unites || 50);
    await supabase
      .from("cabine_accounts")
      .update({
        unites_restantes: (cab.unites_restantes || 0) + ajout,
        unites_totales: (cab.unites_totales || 0) + ajout,
        a_achete: true,
        statut: "actif",
      })
      .eq("cabine_code", p.cabine_code);
    await supabase.from("cabine_paiements").update({ statut: "valide" }).eq("id", p.id);
    await supabase.from("cabine_notifications").insert({
      cabine_code: p.cabine_code,
      titre: "✅ Paiement validé par le DG",
      message: `Ton pack de ${ajout} unités (${Number(p.pack_prix || 0).toLocaleString()} FC) a été activé.`,
      type: "achat",
    });
    alert(`✅ +${ajout} unités ajoutées à ${p.cabine_code}`);
    await chargerBureauDG();
  };

  const dgToggleSuspension = async (cab: any) => {
    const prochainStatut = cab.statut === "suspendu" ? "actif" : "suspendu";
    await supabase.from("cabine_accounts").update({ statut: prochainStatut }).eq("cabine_code", cab.cabine_code);
    await supabase.from("cabine_notifications").insert({
      cabine_code: cab.cabine_code,
      titre: prochainStatut === "suspendu" ? "⛔ Compte suspendu" : "✅ Compte réactivé",
      message:
        prochainStatut === "suspendu"
          ? "Ton compte a été suspendu par le bureau DG."
          : "Ton compte a été réactivé par le bureau DG.",
      type: "dg",
    });
    await chargerBureauDG();
  };

  const marquerLues = async () => {
    await supabase.from("cabine_notifications").update({ lu: true }).eq("cabine_code", cabineCode).eq("lu", false);
    await loadNotifs();
  };

  const sauvegarderNomCabine = async () => {
    if (!nomCabine.trim()) return alert("Mets un nom pour ta cabine");
    if (estSuspendu) return alert("⛔ Compte suspendu. Tu ne peux pas changer ton profil tant que le DG ne t'a pas réactivé.");
    const { error } = await supabase.from("cabine_accounts").update({ nom_cabine: nomCabine.trim() }).eq("cabine_code", cabineCode);
    if (error) return alert("Erreur : " + error.message);
    setEditNomCabine(false);
    await checkAccount();
    alert(`✅ Nom de cabine changé : ${nomCabine.trim()}`);
  };

  const enCharge = deposits.filter(d => d.statut === "en_charge").length;
  const retires = deposits.filter(d => d.statut === "retire").length;
  const problemes = deposits.filter(d => d.statut === "probleme").length;
  const argentJour = deposits
    .filter(d => new Date(d.heure_depot).toDateString() === new Date().toDateString())
    .reduce((s, d) => s + (d.prix || 0), 0);

  const updateObjet = (id: number, patch: Partial<ObjetForm>) =>
    setObjets(list => list.map(o => (o.id === id ? { ...o, ...patch } : o)));

  const ajouterObjet = () => {
    if (objets.length >= 5) return alert("Max 5 objets par client");
    setObjets(list => [...list, newObjet(Date.now())]);
  };

  const retirerObjet = (id: number) => {
    if (objets.length <= 1) return;
    setObjets(list => {
      const target = list.find(o => o.id === id);
      if (target?.photo1) URL.revokeObjectURL(target.photo1);
      if (target?.photo2) URL.revokeObjectURL(target.photo2);
      return list.filter(o => o.id !== id);
    });
  };

  const handlePhoto = async (id: number, e: any, num: 1 | 2) => {
    const file: File | undefined = e.target.files?.[0];
    if (!file) return;
    setStatusText(`Compression photo ${num}...`);
    try {
      const lightCompressed = await compressImage(file, 640, 0.5);
      const preview = URL.createObjectURL(lightCompressed);
      setObjets(list =>
        list.map(o => {
          if (o.id !== id) return o;
          if (num === 1) {
            if (o.photo1) URL.revokeObjectURL(o.photo1);
            return { ...o, photo1: preview, f1: lightCompressed };
          } else {
            if (o.photo2) URL.revokeObjectURL(o.photo2);
            return { ...o, photo2: preview, f2: lightCompressed };
          }
        })
      );
      e.target.value = "";
    } catch (err: any) {
      alert(err?.message || "Erreur lors de la compression de la photo.");
    } finally {
      setStatusText("");
    }
  };

  const uploadPhoto = async (file: File, jetonValue: string, num: number) => {
    const cleanCabine = cabineCode.replace(/[^a-zA-Z0-9_-]/g, "");
    const cleanJeton = jetonValue.trim().replace(/[^a-zA-Z0-9_-]/g, "");
    const fileName = `${cleanCabine}_${cleanJeton}_${num}_${Date.now()}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(fileName, file, {
        contentType: "image/jpeg",
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Upload photo ${num} (${BUCKET_NAME}) : ${uploadError.message}`);
    }

    const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(fileName);
    if (!data?.publicUrl) {
      throw new Error("URL publique introuvable après l'upload.");
    }

    return data.publicUrl;
  };

  const handleDepot = async () => {
    if (loading) return;
    if (estSuspendu) return alert("⛔ Compte suspendu par le DG. Contacte le DG pour réactiver.");
    if (estBloque) return alert("⏰ Essai de 5 jours terminé ou plus d'unités. Achète un pack.");
    if (!nom.trim()) return alert("Nom du client obligatoire");
    if (unitesRestantes < objets.length) {
      return alert(`Tu as ${unitesRestantes} unités, mais tu veux déposer ${objets.length} objets.`);
    }

    for (const o of objets) {
      if (!o.jeton.trim()) return alert("Chaque objet doit avoir un N° Jeton");
      if (!o.f1 || !o.f2) return alert(`Objet Jeton N°${o.jeton} : prends les 2 photos`);
      const doublon = deposits.find(d => d.jeton === o.jeton.trim() && d.statut === "en_charge");
      if (doublon) return alert(`Jeton N°${o.jeton} déjà en charge pour ${doublon.nom_client}`);
    }

    setLoading(true);
    try {
      const groupeId = `GRP-${Date.now()}`;
      const clientNom = nom.trim();
      const nouveauxDepots: Deposit[] = [];

      for (const o of objets) {
        const jetonClean = o.jeton.trim();
        setStatusText(`Upload photo 1 (Jeton ${jetonClean})...`);
        const url1 = await uploadPhoto(o.f1!, jetonClean, 1);

        setStatusText(`Upload photo 2 (Jeton ${jetonClean})...`);
        const url2 = await uploadPhoto(o.f2!, jetonClean, 2);

        setStatusText(`Enregistrement dépôt ${jetonClean}...`);
        const payload = {
          cabine_code: cabineCode,
          nom_client: clientNom,
          jeton: jetonClean,
          type_objet: o.typeObjet,
          prix: Number(o.prix || 0),
          statut: "en_charge" as const,
          photo1: url1,
          photo2: url2,
          groupe_id: groupeId,
          heure_depot: new Date().toISOString(),
        };

        const { data: insertedDeposit, error: insertDepositError } = await supabase
          .from("cabine_deposits")
          .insert(payload)
          .select()
          .single();
        if (insertDepositError) {
          throw new Error(`Enregistrement dépôt : ${insertDepositError.message}`);
        }
        if (insertedDeposit) nouveauxDepots.push(insertedDeposit as Deposit);

        const { error: insertJournalError } = await supabase.from("cabine_journal").insert({
          cabine_code: cabineCode,
          action: "depot",
          jeton: jetonClean,
          type_objet: o.typeObjet,
          nom_client: clientNom,
        });
        if (insertJournalError) {
          throw new Error(`Journal : ${insertJournalError.message}`);
        }
      }

      const nouveauReste = Math.max(0, unitesRestantes - objets.length);
      const { error: updateAccountError } = await supabase
        .from("cabine_accounts")
        .update({ unites_restantes: nouveauReste })
        .eq("cabine_code", cabineCode);
      if (updateAccountError) {
        throw new Error(`Mise à jour unités : ${updateAccountError.message}`);
      }

      const nouveauPct = Math.round(((unitesTotales - nouveauReste) / unitesTotales) * 100);
      if (nouveauPct >= 90) {
        await envoyerNotif("⚠️ 90% consommé", `Tu as consommé ${nouveauPct}% de tes unités. Il ne te reste que ${nouveauReste} unités.`, "alerte");
      } else if (nouveauPct >= 50) {
        await envoyerNotif("📊 50% consommé", `Tu as consommé la moitié de tes unités. Il te reste ${nouveauReste} unités.`, "info");
      }

      objets.forEach(o => {
        if (o.photo1) URL.revokeObjectURL(o.photo1);
        if (o.photo2) URL.revokeObjectURL(o.photo2);
      });

      setDeposits(prev => [...nouveauxDepots, ...prev]);
      setAccount((prev: any) => (prev ? { ...prev, unites_restantes: nouveauReste } : prev));
      setNom("");
      setObjets([newObjet(1)]);
      setTab("accueil");
      alert(`✅ ${objets.length} objet(s) pour ${clientNom} ! Il te reste ${nouveauReste} unités.`);
    } catch (e: any) {
      alert("Erreur : " + (e?.message || "Erreur inconnue"));
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const handleRetrait = async (d: Deposit) => {
    if (estSuspendu) return alert("⛔ Compte suspendu. Contacte le DG.");
    if (!confirm(`Confirmer retrait Jeton N°${d.jeton} - ${d.nom_client} ?`)) return;
    await supabase.from("cabine_deposits").update({ statut: "retire", heure_retrait: new Date().toISOString() }).eq("id", d.id);
    await supabase.from("cabine_journal").insert({
      cabine_code: cabineCode,
      action: "retrait",
      jeton: d.jeton,
      type_objet: d.type_objet,
      nom_client: d.nom_client,
    });
    setDeposits(prev => prev.map(item => (item.id === d.id ? { ...item, statut: "retire" } : item)));
    setSelected(null);
  };

  const handleProbleme = async () => {
    if (!selected) return;
    await supabase.from("cabine_deposits").update({ statut: "probleme" }).eq("id", selected.id);
    await supabase.from("cabine_problemes").insert({
      deposit_id: selected.id,
      cabine_code: cabineCode,
      jeton: selected.jeton,
      ...prob,
    });
    await supabase.from("cabine_journal").insert({
      cabine_code: cabineCode,
      action: "probleme",
      jeton: selected.jeton,
      type_objet: selected.type_objet,
      nom_client: selected.nom_client,
    });
    setDeposits(prev => prev.map(item => (item.id === selected.id ? { ...item, statut: "probleme" } : item)));
    setShowProbleme(false);
    setSelected(null);
    setProb({ nom_complet: "", adresse: "", telephone: "", description: "" });
  };

  const demanderPaiement = async () => {
    if (!packChoisi) return alert("Choisis d'abord un pack");
    if (!numeroPayeur.trim()) return alert("Mets le numéro qui a payé");
    if (!refTransaction.trim()) return alert("Mets le code de transaction reçu par SMS");
    const { error } = await supabase.from("cabine_paiements").insert({
      cabine_code: cabineCode,
      pack_unites: packChoisi.unites,
      pack_prix: packChoisi.prix,
      numero_payeur: numeroPayeur.trim(),
      reference_transaction: refTransaction.trim().toUpperCase(),
    });
    if (error) return alert("Erreur : " + error.message);
    await envoyerNotif(
      "🕐 Paiement en attente",
      `Tu as demandé ${packChoisi.unites} unités (${packChoisi.prix.toLocaleString()} FC). Le DG vérifie ton paiement ${refTransaction.trim().toUpperCase()} sur ${NUMERO_DG}.`,
      "achat"
    );
    setPaiementEnvoye(true);
    setNumeroPayeur("");
    setRefTransaction("");
    alert("✅ Demande envoyée ! Attends que le DG valide. Tu recevras tes unités.");
    await loadNotifs();
  };

  const activerAbonnement = async () => {
    const code = codeActivation.trim().toUpperCase();
    if (!code) return alert("Entre ton code d'activation");
    const { data: codeRow, error } = await supabase
      .from("cabine_codes")
      .select("*")
      .eq("code", code)
      .eq("statut", "disponible")
      .single();
    if (error || !codeRow) return alert("❌ Code invalide ou déjà utilisé.");
    await supabase
      .from("cabine_codes")
      .update({ statut: "utilise", utilise_par: cabineCode, utilise_le: new Date().toISOString() })
      .eq("id", codeRow.id);
    const ajout = codeRow.nb_unites || 50;
    await supabase
      .from("cabine_accounts")
      .update({
        unites_restantes: unitesRestantes + ajout,
        unites_totales: (account?.unites_totales || 0) + ajout,
        a_achete: true,
      })
      .eq("cabine_code", cabineCode);
    await envoyerNotif(
      "✅ Achat réussi",
      `Pack de ${ajout} unités activé (${codeRow.prix_fc?.toLocaleString()} FC). Tu as maintenant ${unitesRestantes + ajout} unités. Merci !`,
      "achat"
    );
    alert(`✅ +${ajout} unités !`);
    setCodeActivation("");
    await checkAccount();
    await loadNotifs();
  };

  const q = search.trim().toLowerCase();
  const filtered = deposits.filter(
    d => q === "" || d.jeton.toLowerCase().includes(q) || d.nom_client.toLowerCase().includes(q)
  );
  const lampe = (s: string) => (s === "en_charge" ? "🟠 En charge" : s === "retire" ? "🟢 Retiré" : "🔴 Problème");

  if (ecran === "login") {
    return (
      <div style={{ width: "100%", maxWidth: "min(480px, 100%)", margin: "0 auto", padding: 16, boxSizing: "border-box" }}>
        <h1 style={{ fontSize: "clamp(22px, 5vw, 24px)", marginBottom: 4 }}>⚡ Cabine Charge</h1>
        <p style={{ fontSize: 13, color: "#64748B", marginTop: 0 }}>Connexion rapide et légère</p>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => {
              setRoleLogin("cabine");
              setLoginError("");
            }}
            style={{
              ...smallBtn,
              border: roleLogin === "cabine" ? "2px solid #F97316" : "1px solid #E2E8F0",
              background: roleLogin === "cabine" ? "#FFF7ED" : "#fff",
              fontWeight: 700,
            }}
          >
            🏪 Gérant Cabine
          </button>
          <button
            type="button"
            onClick={() => {
              setRoleLogin("dg");
              setLoginError("");
            }}
            style={{
              ...smallBtn,
              border: roleLogin === "dg" ? "2px solid #0F172A" : "1px solid #E2E8F0",
              background: roleLogin === "dg" ? "#F1F5F9" : "#fff",
              fontWeight: 700,
            }}
          >
            👔 Bureau DG
          </button>
        </div>

        <form onSubmit={handleConnexion} style={card("#fff")}>
          {roleLogin === "cabine" ? (
            <>
              <label>Code de la cabine</label>
              <input
                style={input}
                value={loginCode}
                onChange={e => setLoginCode(e.target.value)}
                placeholder="Ex: CAB-001"
                autoCapitalize="characters"
              />
            </>
          ) : (
            <>
              <label>Code d'accès DG</label>
              <input
                style={input}
                type="password"
                value={loginPin}
                onChange={e => setLoginPin(e.target.value)}
                placeholder="Entre le code DG"
              />
            </>
          )}

          {loginError && <p style={{ color: "#DC2626", fontSize: 13, marginTop: 0 }}>{loginError}</p>}

          <button type="submit" style={bigBtn(roleLogin === "dg" ? "#0F172A" : "#16A34A")}>
            {roleLogin === "dg" ? "Ouvrir le Bureau DG" : "Se connecter à la cabine"}
          </button>
        </form>
      </div>
    );
  }

  if (ecran === "dg") {
    return (
      <div style={{ width: "100%", maxWidth: "min(480px, 100%)", margin: "0 auto", padding: 16, boxSizing: "border-box" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h1 style={{ fontSize: "clamp(20px, 5vw, 22px)", margin: 0 }}>👔 Bureau du DG</h1>
          <button type="button" style={{ ...smallBtn, width: "auto", padding: "8px 12px" }} onClick={() => setEcran("login")}>
            Déconnexion
          </button>
        </div>

        <button type="button" style={{ ...smallBtn, marginTop: 10 }} onClick={chargerBureauDG} disabled={dgLoading}>
          {dgLoading ? "Chargement..." : "🔄 Actualiser les données DG"}
        </button>

        <h3>Paiements à vérifier ({dgPaiements.filter(p => p.statut !== "valide").length})</h3>
        {dgPaiements.map(p => (
          <div key={p.id} style={card(p.statut === "valide" ? "#F0FDF4" : "#FFFBEB")}>
            <b>{p.cabine_code}</b> • {p.pack_unites} unités • {Number(p.pack_prix || 0).toLocaleString()} FC
            <div style={{ fontSize: 12 }}>
              N° payeur : <b>{p.numero_payeur}</b> • Réf : <b>{p.reference_transaction}</b> • Statut : <b>{p.statut || "en_attente"}</b>
            </div>
            {p.statut !== "valide" && (
              <button type="button" style={{ ...bigBtn("#16A34A"), marginTop: 8, marginBottom: 0 }} onClick={() => dgValiderPaiement(p)}>
                ✅ Valider et envoyer {p.pack_unites} unités
              </button>
            )}
          </div>
        ))}

        <h3>Cabines actives ({dgCabines.length})</h3>
        {dgCabines.map(cab => (
          <div key={cab.cabine_code} style={card("#fff")}>
            <b>{cab.cabine_code}</b> • {cab.nom_cabine || "Ma Cabine"}
            <div style={{ fontSize: 12 }}>
              Unités : <b>{cab.unites_restantes ?? 0}</b> / {cab.unites_totales ?? 0} • Statut : <b>{cab.statut || "actif"}</b>
            </div>
            <button
              type="button"
              style={{ ...smallBtn, marginTop: 6, background: cab.statut === "suspendu" ? "#DCFCE7" : "#FEE2E2" }}
              onClick={() => dgToggleSuspension(cab)}
            >
              {cab.statut === "suspendu" ? "✅ Réactiver la cabine" : "⛔ Suspendre la cabine"}
            </button>
          </div>
        ))}
      </div>
    );
  }

  if (estSuspendu) {
    return (
      <div style={{ width: "100%", maxWidth: "min(480px, 100%)", margin: "0 auto", padding: 16, textAlign: "center", boxSizing: "border-box" }}>
        <h1>⚡ Cabine Charge</h1>
        <div style={{ background: "#FEE2E2", padding: 16, borderRadius: 12 }}>
          <h2>⛔ Compte suspendu</h2>
          <p>
            Ton compte a été suspendu par le bureau DG.
            <br />
            Contacte le DG pour le réactiver.
          </p>
          <p style={{ fontSize: 13 }}>
            Cabine : <b>{cabineCode}</b> - <b>{account?.nom_cabine}</b>
            <br />
            Tes données sont intactes.
          </p>
          <p style={{ fontSize: 12 }}>Tu ne peux pas faire de dépôt, ni retirer, ni changer ton profil tant que tu es suspendu.</p>
        </div>
        <button style={{ ...smallBtn, marginTop: 12 }} onClick={() => checkAccount()}>
          🔄 Vérifier si le DG m'a réactivé
        </button>
        <button style={{ ...smallBtn, marginTop: 8 }} onClick={() => setEcran("login")}>
          Changer de compte
        </button>
      </div>
    );
  }

  if (estBloque && tab !== "compte" && tab !== "notifs") {
    return (
      <div style={{ width: "100%", maxWidth: "min(480px, 100%)", margin: "0 auto", padding: "clamp(10px, 3vw, 16px)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h1 style={{ fontSize: "clamp(20px, 5vw, 22px)" }}>⚡ Cabine Charge</h1>
          <button
            onClick={() => {
              setTab("notifs");
              marquerLues();
            }}
            style={{ border: "none", background: "#fff", fontSize: 22, cursor: "pointer", position: "relative" }}
          >
            🔔
            {nbNonLues > 0 && (
              <span style={{ position: "absolute", top: -4, right: -4, background: "#DC2626", color: "#fff", fontSize: 10, padding: "2px 5px", borderRadius: 99 }}>
                {nbNonLues}
              </span>
            )}
          </button>
        </div>
        <div style={{ background: "#FEF2F2", padding: 16, borderRadius: 12, textAlign: "center" }}>
          <h2>{essaiExpire ? "⏰ Essai de 5 jours terminé" : "⏰ Plus d'unités"}</h2>
          <p>
            {essaiExpire ? `Ton essai de 5 jours est fini le ${dateFinEssai}.` : "Tu as consommé 100% de tes unités."}
            <br />
            Achète un pack pour continuer.
          </p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginTop: 12 }}>
          {PACKS.map(p => (
            <div
              key={p.unites}
              onClick={() => setPackChoisi(p)}
              style={{
                ...card(packChoisi?.unites === p.unites ? "#DCFCE7" : "#FFF7ED"),
                border: packChoisi?.unites === p.unites ? "2px solid #16A34A" : "1px solid #E2E8F0",
              }}
            >
              <b>{p.prix.toLocaleString()} FC</b>
              <div>{p.unites} unités</div>
              <div style={{ fontSize: 12 }}>100 FC / objet</div>
            </div>
          ))}
        </div>
        <button style={{ ...bigBtn("#16A34A"), marginTop: 12 }} onClick={() => setTab("compte")}>
          💳 PAYER SUR {NUMERO_DG} POUR DÉBLOQUER
        </button>
        <p style={{ fontSize: 12, textAlign: "center" }}>Paiement Mobile Money sur {NUMERO_DG} - Vérification par le DG en quelques minutes</p>
        <button style={smallBtn} onClick={() => setTab("compte")}>
          Voir mes objets en lecture seule
        </button>
      </div>
    );
  }

  return (
    <div style={WRAP}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <h1 style={{ fontSize: "clamp(20px, 5vw, 22px)", margin: 0 }}>⚡ Cabine Charge</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            onClick={() => setTab("compte")}
            style={{ border: "1px solid #E2E8F0", background: "#fff", borderRadius: 8, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}
          >
            {cabineCode}
          </button>
          <button
            onClick={() => {
              setTab("notifs");
              marquerLues();
            }}
            style={{ border: "none", background: "#fff", fontSize: 22, cursor: "pointer", position: "relative" }}
          >
            🔔
            {nbNonLues > 0 && (
              <span style={{ position: "absolute", top: -4, right: -4, background: "#DC2626", color: "#fff", fontSize: 10, padding: "2px 5px", borderRadius: 99 }}>
                {nbNonLues}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Mode léger pendant l'enregistrement du client et de ses objets */}
      {tab !== "depot" && (
        <>
          {pctConsomme >= 90 && (
            <div style={{ background: "#FEE2E2", border: "2px solid #DC2626", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              🔴 <b>Tu as consommé {pctConsomme}% de tes unités !</b>
              <br />
              Il ne te reste que {unitesRestantes} unités. Achète un pack vite pour ne pas être bloqué.
              <button style={{ ...smallBtn, marginTop: 6, background: "#DC2626", color: "#fff", border: "none" }} onClick={() => setTab("compte")}>
                Acheter un pack →
              </button>
            </div>
          )}
          {pctConsomme >= 80 && pctConsomme < 90 && (
            <div style={{ background: "#FEF3C7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              ⚠️ Tu as consommé {pctConsomme}% de tes unités. Il te reste {unitesRestantes} unités.
            </div>
          )}
          {pctConsomme >= 50 && pctConsomme < 80 && (
            <div style={{ background: "#FEF3C7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              📊 Tu as consommé {pctConsomme}% de tes unités. Il te reste {unitesRestantes} unités.
            </div>
          )}

          {!account?.a_achete ? (
            <div style={{ background: joursEssaiRestants <= 1 ? "#FEE2E2" : "#DCFCE7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              🎁 <b>Essai gratuit : {joursEssaiRestants} jour(s) restant(s) sur 5</b> - Fin le {dateFinEssai}
              <br />
              🪙 {unitesRestantes} unités gratuites restantes sur {unitesTotales}
              <div style={{ background: "#fff", height: 6, borderRadius: 99, marginTop: 6, overflow: "hidden" }}>
                <div style={{ width: `${(joursEssaiRestants / 5) * 100}%`, height: "100%", background: joursEssaiRestants <= 1 ? "#DC2626" : "#16A34A" }} />
              </div>
            </div>
          ) : (
            <div style={{ background: "#DCFCE7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              ✅ <b>{unitesRestantes} unités restantes</b> sur {unitesTotales} - {pctConsomme}% consommé
              <div style={{ background: "#fff", height: 6, borderRadius: 99, marginTop: 6, overflow: "hidden" }}>
                <div style={{ width: `${100 - pctConsomme}%`, height: "100%", background: pctConsomme >= 90 ? "#DC2626" : "#16A34A" }} />
              </div>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "clamp(6px, 2vw, 8px)", marginTop: 12 }}>
            <div style={card("#FFF7ED")}>
              <b style={{ fontSize: "clamp(18px, 5vw, 20px)" }}>{enCharge}</b>
              <div>En charge</div>
            </div>
            <div style={card("#F0FDF4")}>
              <b style={{ fontSize: "clamp(18px, 5vw, 20px)" }}>{retires}</b>
              <div>Retirés</div>
            </div>
            <div style={card("#FEF2F2")}>
              <b style={{ fontSize: "clamp(18px, 5vw, 20px)" }}>{problemes}</b>
              <div>Problèmes</div>
            </div>
          </div>

          <div style={{ ...card("#fff"), marginTop: 8, display: "flex", justifyContent: "space-between" }}>
            <span>💰 Argent du jour</span>
            <b>{argentJour.toLocaleString()} FC</b>
          </div>
        </>
      )}

      {tab === "notifs" && (
        <div>
          <h2>🔔 Notifications</h2>
          <p style={{ fontSize: 13 }}>Alertes consommation, achats et messages du DG.</p>
          {notifs.length === 0 && <p>Aucune notification pour le moment.</p>}
          {notifs.map(n => (
            <div
              key={n.id}
              style={card(n.type === "alerte" ? "#FEE2E2" : n.type === "achat" ? "#F0FDF4" : n.type === "dg" ? "#DBEAFE" : "#fff")}
            >
              <b>{n.titre}</b> • <span style={{ fontSize: 11 }}>{new Date(n.created_at).toLocaleString("fr-FR")}</span>
              <br />
              <span style={{ fontSize: 13 }}>{n.message}</span>
            </div>
          ))}
        </div>
      )}

      {tab === "accueil" && (
        <div>
          <h3>Actions rapides</h3>
          <button style={bigBtn("#F97316")} onClick={() => setTab("depot")}>
            + Nouveau dépôt
          </button>
          <button style={bigBtn("#0F172A")} onClick={() => setTab("recherche")}>
            🔍 Rechercher un jeton
          </button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginTop: 8 }}>
            <button style={smallBtn} onClick={() => setTab("carnet")}>
              📕 Carnet ({problemes})
            </button>
            <button style={smallBtn} onClick={() => setTab("journal")}>
              📓 Journal
            </button>
          </div>
          <h3>En charge maintenant - {account?.nom_cabine}</h3>
          {deposits
            .filter(d => d.statut === "en_charge")
            .slice(0, 5)
            .map(d => (
              <div key={d.id} onClick={() => setSelected(d)} style={card("#fff")}>
                <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}
                <div>{lampe(d.statut)} • {(d.prix || 0).toLocaleString()} FC</div>
                {d.photo1 && <img src={d.photo1} alt="" loading="lazy" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
              </div>
            ))}
        </div>
      )}

      {tab === "depot" && (
        <div>
          <h2>Nouveau dépôt (mode léger)</h2>
          <label>Nom du client *</label>
          <input style={input} value={nom} onChange={e => setNom(e.target.value)} placeholder="Ex: Jean" />
          <p style={{ fontSize: 13 }}>
            📦 {objets.length} objet(s) = {objets.length} unité(s) • Reste {unitesRestantes} unités
          </p>
          {statusText && (
            <div style={{ background: "#EFF6FF", color: "#1E3A8A", padding: 10, borderRadius: 10, marginBottom: 10, fontSize: 13, fontWeight: 600 }}>
              ⏳ {statusText}
            </div>
          )}
          {objets.map((o, idx) => (
            <div key={o.id} style={{ border: "2px solid #F97316", borderRadius: 12, padding: 12, marginBottom: 12, background: "#FFFBEB" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <b>Objet {idx + 1}</b>
                {objets.length > 1 && (
                  <button onClick={() => retirerObjet(o.id)} style={{ border: "none", background: "#FEE2E2", padding: "6px 10px", borderRadius: 20 }}>
                    ✖ Retirer
                  </button>
                )}
              </div>
              <label style={{ marginTop: 8, display: "block" }}>N° Jeton *</label>
              <input style={input} value={o.jeton} onChange={e => updateObjet(o.id, { jeton: e.target.value })} placeholder="Ex: 045" inputMode="numeric" />
              <label>Type d'objet</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {TYPES.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => updateObjet(o.id, { typeObjet: t })}
                    style={{
                      padding: "8px 12px",
                      borderRadius: 20,
                      border: o.typeObjet === t ? "2px solid #F97316" : "1px solid #E2E8F0",
                      background: o.typeObjet === t ? "#FFF7ED" : "#fff",
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <label style={{ marginTop: 10, display: "block" }}>Prix (FC)</label>
              <input style={input} value={o.prix} onChange={e => updateObjet(o.id, { prix: e.target.value })} placeholder="Ex: 1000" inputMode="numeric" />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
                <label style={card("#fff")}>
                  📸 Photo 1 * {o.f1 ? `(${Math.max(1, Math.round(o.f1.size / 1024))} Ko)` : ""}
                  <input type="file" accept="image/*" capture="environment" onChange={e => handlePhoto(o.id, e, 1)} style={{ width: "100%" }} />
                  {o.photo1 && <img src={o.photo1} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
                </label>
                <label style={card("#fff")}>
                  📸 Photo 2 * {o.f2 ? `(${Math.max(1, Math.round(o.f2.size / 1024))} Ko)` : ""}
                  <input type="file" accept="image/*" capture="environment" onChange={e => handlePhoto(o.id, e, 2)} style={{ width: "100%" }} />
                  {o.photo2 && <img src={o.photo2} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
                </label>
              </div>
            </div>
          ))}
          <button type="button" style={{ ...smallBtn, border: "2px dashed #F97316", background: "#FFF7ED", fontWeight: 700 }} onClick={ajouterObjet} disabled={loading}>
            + Ajouter un autre objet pour ce même client
          </button>
          <button type="button" style={bigBtn("#16A34A")} onClick={handleDepot} disabled={loading}>
            {loading ? statusText || "Upload..." : `✅ ENREGISTRER ${objets.length} OBJET(S)`}
          </button>
        </div>
      )}

      {tab === "recherche" && (
        <div>
          <h2>Rechercher par jeton ou client</h2>
          <input
            style={{ ...input, fontSize: "clamp(16px, 5vw, 20px)", textAlign: "center" }}
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Tape N° Jeton ou nom"
          />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "clamp(6px, 2vw, 8px)" }}>
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map(n => (
              <button
                key={n}
                style={numBtn}
                onClick={() => {
                  if (n === "C") setSearch("");
                  else if (n === "⌫") setSearch(s => s.slice(0, -1));
                  else setSearch(s => s + n);
                }}
              >
                {n}
              </button>
            ))}
          </div>
          {filtered.map(d => (
            <div key={d.id} onClick={() => setSelected(d)} style={card("#fff")}>
              <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}
              <div>{lampe(d.statut)} • {(d.prix || 0).toLocaleString()} FC</div>
              {d.photo1 && <img src={d.photo1} alt="" loading="lazy" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
            </div>
          ))}
          {search && filtered.length === 0 && <p>Aucun objet trouvé.</p>}
        </div>
      )}

      {tab === "carnet" && (
        <div>
          <h2>📕 Carnet de problème (conservé à long terme)</h2>
          {deposits
            .filter(d => d.statut === "probleme")
            .map(d => {
              const fiche = problemesDetails.find(p => p.deposit_id === d.id || p.jeton === d.jeton);
              return (
                <div key={d.id} style={card("#FEF2F2")}>
                  <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}
                  <div>🔴 Problème • {new Date(d.heure_depot).toLocaleDateString("fr-FR")}</div>
                  {fiche && (
                    <div style={{ fontSize: 12, marginTop: 4 }}>
                      {fiche.nom_complet && <div>Client : {fiche.nom_complet}</div>}
                      {fiche.telephone && <div>Tél : {fiche.telephone}</div>}
                      {fiche.adresse && <div>Adresse : {fiche.adresse}</div>}
                      {fiche.description && <div>Note : {fiche.description}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          {problemes === 0 && <p>Aucun problème.</p>}
        </div>
      )}

      {tab === "journal" && (
        <div>
          <h2>📓 Journal</h2>
          {journal.map((j: any) => (
            <div key={j.id} style={card("#fff")}>
              {new Date(j.heure).toLocaleTimeString("fr-FR")} - <b>{j.action}</b> - Jeton N°{j.jeton} - {j.type_objet} - {j.nom_client}
            </div>
          ))}
        </div>
      )}

      {tab === "compte" && (
        <div>
          <h2>Mon compte</h2>
          <div style={card("#FFFBEB")}>
            <b>👤 Mon profil - Ma cabine</b>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              Code : <b>{cabineCode}</b>
            </div>
            {!editNomCabine ? (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6 }}>
                <span style={{ fontSize: 16 }}>
                  Nom : <b>{account?.nom_cabine || "Ma Cabine"}</b>
                </span>
                <button
                  style={{ ...smallBtn, width: "auto", padding: "8px 12px" }}
                  onClick={() => {
                    setNomCabine(account?.nom_cabine || "");
                    setEditNomCabine(true);
                  }}
                >
                  ✏️ Changer mon nom
                </button>
              </div>
            ) : (
              <div style={{ marginTop: 6 }}>
                <input style={input} value={nomCabine} onChange={e => setNomCabine(e.target.value)} placeholder="Ex: Cabine Charge - Marché Central" />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button style={bigBtn("#16A34A")} onClick={sauvegarderNomCabine}>
                    💾 Enregistrer
                  </button>
                  <button style={smallBtn} onClick={() => setEditNomCabine(false)}>
                    Annuler
                  </button>
                </div>
              </div>
            )}
            <div style={{ fontSize: 13, marginTop: 8 }}>
              Essai : <b>{joursEssaiRestants} jour(s) / 5</b> - Fin : {dateFinEssai}
              <br />
              Unités : <b>{unitesRestantes} / {unitesTotales}</b> - {pctConsomme}% consommé
              <br />
              Statut : <b>{estSuspendu ? "Suspendu ⛔" : estBloque ? "Bloqué ⏰" : "Actif ✅"}</b>
            </div>
            <button type="button" style={{ ...smallBtn, marginTop: 10 }} onClick={() => setEcran("login")}>
              🔓 Se déconnecter / Changer de cabine
            </button>
          </div>

          <h3>Acheter des unités</h3>
          {PACKS.map(p => (
            <div
              key={p.unites}
              onClick={() => setPackChoisi(p)}
              style={{
                ...card(packChoisi?.unites === p.unites ? "#DCFCE7" : "#FFFBEB"),
                border: packChoisi?.unites === p.unites ? "2px solid #16A34A" : "1px solid #E2E8F0",
              }}
            >
              <b>
                {p.unites} unités - {p.prix.toLocaleString()} FC
              </b>{" "}
              {packChoisi?.unites === p.unites && "✅"}
              <div style={{ fontSize: 12 }}>100 FC / objet</div>
            </div>
          ))}

          {packChoisi && (
            <div style={{ background: "#F0FDF4", padding: 14, borderRadius: 12, marginTop: 10 }}>
              <h3 style={{ marginTop: 0 }}>Paie sur ce numéro</h3>
              <p>
                Envoie <b>{packChoisi.prix.toLocaleString()} FC</b> par Mobile Money sur :
              </p>
              <div style={{ background: "#fff", padding: 12, borderRadius: 10, textAlign: "center", border: "2px dashed #16A34A" }}>
                <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: 1 }}>{NUMERO_DG}</div>
                <div style={{ fontSize: 12 }}>M-Pesa / Orange Money / Airtel Money</div>
              </div>
              <label>Ton numéro qui a payé *</label>
              <input style={input} value={numeroPayeur} onChange={e => setNumeroPayeur(e.target.value)} placeholder="Ex: 0812345678" inputMode="tel" />
              <label>Code de transaction reçu par SMS *</label>
              <input style={input} value={refTransaction} onChange={e => setRefTransaction(e.target.value)} placeholder="Ex: MP240123456" />
              <button style={bigBtn("#16A34A")} onClick={demanderPaiement}>
                ✅ J'AI PAYÉ, VÉRIFIER MON PAIEMENT
              </button>
            </div>
          )}

          {paiementEnvoye && (
            <div style={{ background: "#FEF3C7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              🕐 Demande envoyée. Va dans 🔔 Notifications pour voir quand c'est validé.
            </div>
          )}

          <h3 style={{ marginTop: 16 }}>Tu as déjà un code d'activation ?</h3>
          <label>Code reçu sur WhatsApp</label>
          <input style={input} value={codeActivation} onChange={e => setCodeActivation(e.target.value)} placeholder="Ex: CAB100-ABC123" />
          <button style={bigBtn("#0F172A")} onClick={activerAbonnement}>
            Activer avec un code
          </button>
        </div>
      )}

      {selected && (
        <div style={modal}>
          <div style={modalBox}>
            <h3>Jeton N°{selected.jeton}</h3>
            {selected.photo1 && <img src={selected.photo1} alt="" style={{ width: "100%", borderRadius: 10, aspectRatio: "4/3", objectFit: "cover" }} />}
            {selected.photo2 && <img src={selected.photo2} alt="" style={{ width: "100%", borderRadius: 10, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
            <p>
              {selected.type_objet} • {selected.nom_client}
              <br />
              {lampe(selected.statut)} • {(selected.prix || 0).toLocaleString()} FC
              <br />
              Dépôt : {new Date(selected.heure_depot).toLocaleString("fr-FR")}
            </p>
            {!showProbleme ? (
              <>
                <button style={bigBtn("#16A34A")} onClick={() => handleRetrait(selected)}>
                  ✅ RETIRER
                </button>
                <button style={bigBtn("#DC2626")} onClick={() => setShowProbleme(true)}>
                  ⚠️ PROBLÈME
                </button>
                <button style={smallBtn} onClick={() => setSelected(null)}>
                  Fermer
                </button>
              </>
            ) : (
              <>
                <input style={input} placeholder="Nom complet" value={prob.nom_complet} onChange={e => setProb({ ...prob, nom_complet: e.target.value })} />
                <input style={input} placeholder="Adresse" value={prob.adresse} onChange={e => setProb({ ...prob, adresse: e.target.value })} />
                <input style={input} placeholder="N° Téléphone" value={prob.telephone} onChange={e => setProb({ ...prob, telephone: e.target.value })} />
                <textarea style={input} placeholder="Description du problème" value={prob.description} onChange={e => setProb({ ...prob, description: e.target.value })} />
                <button style={bigBtn("#DC2626")} onClick={handleProbleme}>
                  Envoyer au carnet
                </button>
                <button style={smallBtn} onClick={() => setShowProbleme(false)}>
                  Retour
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div
        style={{
          position: "fixed",
          bottom: 0,
          left: "50%",
          transform: "translateX(-50%)",
          width: "100%",
          maxWidth: "min(480px, 100%)",
          background: "#fff",
          borderTop: "1px solid #E2E8F0",
          display: "flex",
          paddingBottom: "env(safe-area-inset-bottom)",
          zIndex: 40,
        }}
      >
        <button style={navBtn} onClick={() => setTab("accueil")}>
          🏠
          <br />
          Accueil
        </button>
        <button style={navBtn} onClick={() => setTab("depot")}>
          ➕
          <br />
          Dépôt
        </button>
        <button style={navBtn} onClick={() => setTab("recherche")}>
          🔍
          <br />
          Recherche
        </button>
        <button style={navBtn} onClick={() => setTab("journal")}>
          📓
          <br />
          Journal
        </button>
        <button
          style={navBtn}
          onClick={() => {
            setTab("notifs");
            marquerLues();
          }}
        >
          🔔
          <br />
          Notifs {nbNonLues > 0 ? `(${nbNonLues})` : ""}
        </button>
      </div>
    </div>
  );
}

const card = (bg: string): any => ({
  background: bg,
  padding: "clamp(10px, 3vw, 12px)",
  borderRadius: 12,
  marginBottom: 8,
  cursor: "pointer",
  overflowWrap: "break-word",
});

const input: any = {
  width: "100%",
  padding: "clamp(11px, 3vw, 12px)",
  borderRadius: 10,
  border: "1px solid #E2E8F0",
  margin: "6px 0 12px",
  boxSizing: "border-box",
  fontSize: 16,
};

const bigBtn = (bg: string): any => ({
  width: "100%",
  padding: "clamp(12px, 3.5vw, 14px)",
  borderRadius: 12,
  border: "none",
  background: bg,
  color: "#fff",
  fontWeight: 700,
  marginBottom: 8,
  cursor: "pointer",
  fontSize: "clamp(14px, 4vw, 16px)",
});

const smallBtn: any = {
  padding: 12,
  borderRadius: 12,
  border: "1px solid #E2E8F0",
  background: "#fff",
  cursor: "pointer",
  width: "100%",
  fontSize: 15,
};

const numBtn: any = {
  padding: "clamp(12px, 4vw, 16px)",
  fontSize: "clamp(18px, 5vw, 20px)",
  borderRadius: 12,
  border: "1px solid #E2E8F0",
  background: "#fff",
  cursor: "pointer",
};

const navBtn: any = {
  flex: 1,
  padding: "10px 2px",
  border: "none",
  background: "#fff",
  cursor: "pointer",
  fontSize: "clamp(10px, 3vw, 12px)",
  minWidth: 0,
};

const modal: any = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.5)",
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "center",
  zIndex: 50,
  paddingBottom: "env(safe-area-inset-bottom)",
};

const modalBox: any = {
  background: "#fff",
  width: "100%",
  maxWidth: "min(480px, 100%)",
  padding: "clamp(12px, 4vw, 16px)",
  borderRadius: "20px 20px 0 0",
  maxHeight: "90vh",
  overflowY: "auto",
  paddingBottom: "calc(16px + env(safe-area-inset-bottom))",
};
