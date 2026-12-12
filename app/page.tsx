"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase, Deposit } from "../lib/supabase";

const TYPES = ["Téléphone", "Batterie", "Ventilo", "Ordinateur", "Powerbank", "Autre"];
const PACKS_DEFAUT = [
  { unites: 50, prix: 5000 },
  { unites: 100, prix: 10000 },
  { unites: 150, prix: 15000 },
  { unites: 200, prix: 20000 },
  { unites: 300, prix: 30000 },
];
const NUMERO_DG = "0825888889";
const BUCKET_NAME = "cabine-charge-photos";
const SESSION_KEY = "cabine_charge_active_code";

const safeGetSessionCode = (): string => {
  try {
    return (window.sessionStorage.getItem(SESSION_KEY) || window.localStorage.getItem(SESSION_KEY) || "").trim().toUpperCase();
  } catch {
    return "";
  }
};

const safeSetSessionCode = (code: string) => {
  try {
    const clean = code.trim().toUpperCase();
    if (clean) {
      window.sessionStorage.setItem(SESSION_KEY, clean);
      window.localStorage.setItem(SESSION_KEY, clean);
    } else {
      window.sessionStorage.removeItem(SESSION_KEY);
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore si le stockage du navigateur est plein ou bloqué
  }
};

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
      reject(new Error("Impossible de lire l'image."));
    };
    img.src = tempUrl;
  });
};

export default function Home() {
  // Authentification : "login" | "register" | "recover" | "cabine"
  const [ecran, setEcran] = useState<"login" | "register" | "recover" | "cabine">("login");
  const [identifiantLogin, setIdentifiantLogin] = useState("");
  const [passwordLogin, setPasswordLogin] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Formulaire création de cabine
  const [regNom, setRegNom] = useState("");
  const [regPrenom, setRegPrenom] = useState("");
  const [regEtablissement, setRegEtablissement] = useState("");
  const [regGmail, setRegGmail] = useState("");
  const [regPassword, setRegPassword] = useState("");

  // Récupération de mot de passe via Gmail
  const [recGmail, setRecGmail] = useState("");
  const [recNewPassword, setRecNewPassword] = useState("");

  const [cabineCode, setCabineCode] = useState("");
  const [packs, setPacks] = useState(PACKS_DEFAUT);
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

  // Demande d'abonnement avec capture d'écran
  const [packChoisi, setPackChoisi] = useState<{ unites: number; prix: number } | null>(null);
  const [numeroPayeur, setNumeroPayeur] = useState("");
  const [refTransaction, setRefTransaction] = useState("");
  const [captureFile, setCaptureFile] = useState<File | null>(null);
  const [capturePreview, setCapturePreview] = useState("");
  const [paiementEnvoye, setPaiementEnvoye] = useState(false);

  // Restauration de session au montage si un code cabine actif existe
  useEffect(() => {
    const savedCode = safeGetSessionCode();
    if (savedCode) {
      setCabineCode(savedCode);
      setEcran("cabine");
    }
  }, []);

  const checkAccount = useCallback(
    async (codeOverride?: string) => {
      const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
      if (!targetCode) return;
      const { data } = await supabase.from("cabine_accounts").select("*").eq("cabine_code", targetCode).single();
      if (data) {
        setAccount(data);
        setNomCabine(data.nom_cabine || "Ma Cabine");
        const baseDate = data.trial_end
          ? new Date(data.trial_end)
          : new Date(new Date(data.date_ouverture || data.created_at || Date.now()).getTime() + 5 * 24 * 60 * 60 * 1000);
        setDateFinEssai(baseDate.toLocaleDateString("fr-FR"));
        setJoursEssaiRestants(Math.max(0, Math.ceil((baseDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))));
      }
    },
    [cabineCode]
  );

  const loadDeposits = useCallback(
    async (codeOverride?: string) => {
      const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
      if (!targetCode) return;
      const { data } = await supabase
        .from("cabine_deposits")
        .select("id, cabine_code, nom_client, jeton, type_objet, prix, statut, photo1, photo2, heure_depot, heure_retrait, groupe_id")
        .eq("cabine_code", targetCode)
        .order("heure_depot", { ascending: false })
        .limit(100);
      if (data) setDeposits(data as Deposit[]);
    },
    [cabineCode]
  );

  const loadJournal = useCallback(
    async (codeOverride?: string) => {
      const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
      const { data: j } = await supabase
        .from("cabine_journal")
        .select("*")
        .eq("cabine_code", targetCode)
        .order("heure", { ascending: false })
        .limit(50);
      if (j) setJournal(j);
    },
    [cabineCode]
  );

  const loadCarnetDetails = useCallback(
    async (codeOverride?: string) => {
      const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
      const { data: p } = await supabase
        .from("cabine_problemes")
        .select("*")
        .eq("cabine_code", targetCode)
        .order("id", { ascending: false })
        .limit(100);
      if (p) setProblemesDetails(p);
    },
    [cabineCode]
  );

  const loadNotifs = useCallback(
    async (codeOverride?: string) => {
      const targetCode = (codeOverride || cabineCode).trim().toUpperCase();
      const { data } = await supabase
        .from("cabine_notifications")
        .select("*")
        .eq("cabine_code", targetCode)
        .order("created_at", { ascending: false })
        .limit(30);
      if (data) setNotifs(data);
    },
    [cabineCode]
  );

  const envoyerNotif = async (titre: string, message: string, type: string) => {
    await supabase.from("cabine_notifications").insert({ cabine_code: cabineCode, titre, message, type });
    await loadNotifs();
  };

  useEffect(() => {
    if (ecran !== "cabine" || !cabineCode) return;
    let actif = true;
    (async () => {
      await supabase.rpc("executer_nettoyage_cabine");
      const { data: cfg } = await supabase.from("cabine_config").select("packs").eq("id", 1).single();
      if (cfg?.packs && Array.isArray(cfg.packs)) setPacks(cfg.packs);
      if (!actif) return;
      await Promise.all([checkAccount(cabineCode), loadDeposits(cabineCode), loadNotifs(cabineCode)]);
    })();
    return () => {
      actif = false;
    };
  }, [ecran, cabineCode, checkAccount, loadDeposits, loadNotifs]);

  useEffect(() => {
    if (ecran !== "cabine" || !cabineCode) return;
    if (tab === "journal") loadJournal(cabineCode);
    if (tab === "carnet") {
      loadDeposits(cabineCode);
      loadCarnetDetails(cabineCode);
    }
    if (tab === "notifs") loadNotifs(cabineCode);
  }, [tab, ecran, cabineCode, loadJournal, loadDeposits, loadCarnetDetails, loadNotifs]);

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

  const seDeconnecter = () => {
    safeSetSessionCode("");
    setCabineCode("");
    setAccount(null);
    setEcran("login");
  };

  // --- CRÉATION DE CABINE PAR LE GÉRANT ---
  const handleCreerCabine = async (e: any) => {
    e.preventDefault();
    setAuthError("");
    const nomG = regNom.trim();
    const prenomG = regPrenom.trim();
    const etab = regEtablissement.trim();
    const gmail = regGmail.trim().toLowerCase();
    const pwd = regPassword.trim();

    if (!nomG || !prenomG || !etab || !gmail || !pwd) {
      setAuthError("Tous les champs sont obligatoires.");
      return;
    }
    if (!gmail.endsWith("@gmail.com")) {
      setAuthError("Entre une adresse Gmail valide (ex: nom@gmail.com).");
      return;
    }
    if (pwd.length < 4) {
      setAuthError("Le mot de passe doit contenir au moins 4 caractères.");
      return;
    }

    setAuthLoading(true);
    try {
      const { data: existant } = await supabase
        .from("cabine_accounts")
        .select("cabine_code")
        .eq("email_recuperation", gmail)
        .maybeSingle();

      if (existant) {
        setAuthError(`Cet email Gmail est déjà lié à la cabine ${existant.cabine_code}.`);
        return;
      }

      const nouveauCode = await genererCodeCabineUnique();
      const trialEnd = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

      const { error } = await supabase.from("cabine_accounts").insert({
        cabine_code: nouveauCode,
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

      if (error) {
        setAuthError("Erreur création cabine : " + error.message);
        return;
      }

      safeSetSessionCode(nouveauCode);
      setCabineCode(nouveauCode);
      setTab("accueil");
      setEcran("cabine");
      alert(`✅ Cabine créée avec succès !\nVotre code cabine est : ${nouveauCode}\nConservez-le précieusement.`);
    } finally {
      setAuthLoading(false);
    }
  };

  // --- CONNEXION GÉRANT ---
  const handleLoginCabine = async (e: any) => {
    e.preventDefault();
    setAuthError("");
    const idVal = identifiantLogin.trim();
    const pwd = passwordLogin.trim();
    if (!idVal || !pwd) {
      setAuthError("Entre ton code cabine (ou Gmail) et ton mot de passe.");
      return;
    }

    setAuthLoading(true);
    try {
      const isEmail = idVal.includes("@");
      const query = supabase.from("cabine_accounts").select("*");
      const { data } = isEmail
        ? await query.eq("email_recuperation", idVal.toLowerCase()).maybeSingle()
        : await query.eq("cabine_code", idVal.toUpperCase()).maybeSingle();

      if (!data) {
        setAuthError("Cabine introuvable. Vérifie le code ou l'adresse Gmail.");
        return;
      }

      if (data.mot_de_passe && data.mot_de_passe !== pwd) {
        setAuthError("Mot de passe incorrect.");
        return;
      }

      safeSetSessionCode(data.cabine_code);
      setCabineCode(data.cabine_code);
      setTab("accueil");
      setEcran("cabine");
    } finally {
      setAuthLoading(false);
    }
  };

  // --- RÉCUPÉRATION MOT DE PASSE VIA GMAIL ---
  const handleRecupererMotDePasse = async (e: any) => {
    e.preventDefault();
    setAuthError("");
    const gmail = recGmail.trim().toLowerCase();
    const newPwd = recNewPassword.trim();
    if (!gmail || !newPwd) {
      setAuthError("Entre ton adresse Gmail et le nouveau mot de passe.");
      return;
    }
    if (newPwd.length < 4) {
      setAuthError("Le nouveau mot de passe doit contenir au moins 4 caractères.");
      return;
    }

    setAuthLoading(true);
    try {
      const { data } = await supabase
        .from("cabine_accounts")
        .select("cabine_code, nom_cabine")
        .eq("email_recuperation", gmail)
        .maybeSingle();

      if (!data) {
        setAuthError("Aucune cabine trouvée avec cette adresse Gmail.");
        return;
      }

      const { error } = await supabase
        .from("cabine_accounts")
        .update({ mot_de_passe: newPwd })
        .eq("cabine_code", data.cabine_code);

      if (error) {
        setAuthError("Erreur : " + error.message);
        return;
      }

      alert(`✅ Mot de passe réinitialisé pour ${data.nom_cabine} (${data.cabine_code}).`);
      setIdentifiantLogin(data.cabine_code);
      setPasswordLogin("");
      setRecGmail("");
      setRecNewPassword("");
      setEcran("login");
    } finally {
      setAuthLoading(false);
    }
  };

  const marquerLues = async () => {
    await supabase.from("cabine_notifications").update({ lu: true }).eq("cabine_code", cabineCode).eq("lu", false);
    await loadNotifs();
  };

  const sauvegarderNomCabine = async () => {
    if (!nomCabine.trim()) return alert("Mets un nom pour ta cabine");
    if (estSuspendu) return alert("⛔ Compte suspendu.");
    const { error } = await supabase.from("cabine_accounts").update({ nom_cabine: nomCabine.trim() }).eq("cabine_code", cabineCode);
    if (error) return alert("Erreur : " + error.message);
    setEditNomCabine(false);
    await checkAccount();
    alert(`✅ Nom de cabine mis à jour : ${nomCabine.trim()}`);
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
      alert(err?.message || "Erreur lors de la compression.");
    } finally {
      setStatusText("");
    }
  };

  const handleCapturePaiement = async (e: any) => {
    const file: File | undefined = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 720, 0.55);
      if (capturePreview) URL.revokeObjectURL(capturePreview);
      setCaptureFile(compressed);
      setCapturePreview(URL.createObjectURL(compressed));
      e.target.value = "";
    } catch (err: any) {
      alert(err?.message || "Erreur lors de la lecture de la capture.");
    }
  };

  const uploadStorageFile = async (file: File, prefix: string) => {
    const cleanCabine = cabineCode.replace(/[^a-zA-Z0-9_-]/g, "");
    const fileName = `${cleanCabine}_${prefix}_${Date.now()}.jpg`;
    const { error: uploadError } = await supabase.storage.from(BUCKET_NAME).upload(fileName, file, {
      contentType: "image/jpeg",
      upsert: true,
    });
    if (uploadError) {
      throw new Error(`Storage (${BUCKET_NAME}) : ${uploadError.message}`);
    }
    const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(fileName);
    return data.publicUrl;
  };

  const handleDepot = async () => {
    if (loading) return;
    if (estSuspendu) return alert("⛔ Compte suspendu par le DG.");
    if (estBloque) return alert("⏰ Essai terminé ou plus d'unités. Demande un abonnement.");
    if (!nom.trim()) return alert("Nom du client obligatoire");
    if (unitesRestantes < objets.length) return alert(`Il te reste ${unitesRestantes} unités pour ${objets.length} objets.`);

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
        setStatusText(`Upload photo 1 (${jetonClean})...`);
        const url1 = await uploadStorageFile(o.f1!, `${jetonClean}_1`);
        setStatusText(`Upload photo 2 (${jetonClean})...`);
        const url2 = await uploadStorageFile(o.f2!, `${jetonClean}_2`);

        setStatusText(`Enregistrement ${jetonClean}...`);
        const { data: insertedDeposit, error: insertDepositError } = await supabase
          .from("cabine_deposits")
          .insert({
            cabine_code: cabineCode,
            nom_client: clientNom,
            jeton: jetonClean,
            type_objet: o.typeObjet,
            prix: Number(o.prix || 0),
            statut: "en_charge",
            photo1: url1,
            photo2: url2,
            groupe_id: groupeId,
            heure_depot: new Date().toISOString(),
          })
          .select()
          .single();
        if (insertDepositError) throw new Error(insertDepositError.message);
        if (insertedDeposit) nouveauxDepots.push(insertedDeposit as Deposit);

        await supabase.from("cabine_journal").insert({
          cabine_code: cabineCode,
          action: "depot",
          jeton: jetonClean,
          type_objet: o.typeObjet,
          nom_client: clientNom,
        });
      }

      const nouveauReste = Math.max(0, unitesRestantes - objets.length);
      const { error: updateUnitsError } = await supabase
        .from("cabine_accounts")
        .update({ unites_restantes: nouveauReste })
        .eq("cabine_code", cabineCode);
      if (updateUnitsError) throw new Error(updateUnitsError.message);

      objets.forEach(o => {
        if (o.photo1) URL.revokeObjectURL(o.photo1);
        if (o.photo2) URL.revokeObjectURL(o.photo2);
      });

      setDeposits(prev => [...nouveauxDepots, ...prev]);
      setAccount((prev: any) => (prev ? { ...prev, unites_restantes: nouveauReste } : prev));
      setNom("");
      setObjets([newObjet(1)]);
      setTab("accueil");
      alert(`✅ ${objets.length} objet(s) enregistrés ! Reste ${nouveauReste} unités.`);
    } catch (e: any) {
      alert("Erreur : " + (e?.message || "Erreur inconnue"));
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const handleRetrait = async (d: Deposit) => {
    if (estSuspendu) return alert("⛔ Compte suspendu.");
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
    if (loading) return;
    if (!packChoisi) return alert("Choisis d'abord un pack");
    if (!numeroPayeur.trim()) return alert("Mets le numéro qui a effectué le dépôt");
    if (!refTransaction.trim()) return alert("Mets la référence de transaction reçue par SMS");
    if (!captureFile) return alert("Ajoute la capture d'écran du dépôt / reçu Mobile Money");

    setLoading(true);
    setStatusText("Envoi de la capture du dépôt...");
    try {
      const preuveUrl = await uploadStorageFile(captureFile, "preuve_depot");

      const { error } = await supabase.from("cabine_paiements").insert({
        cabine_code: cabineCode,
        pack_unites: packChoisi.unites,
        pack_prix: packChoisi.prix,
        numero_payeur: numeroPayeur.trim(),
        reference_transaction: refTransaction.trim().toUpperCase(),
        preuve_url: preuveUrl,
        statut: "en_attente",
      });
      if (error) throw new Error(error.message);

      await envoyerNotif(
        "🕐 Demande d'abonnement envoyée",
        `Demande de ${packChoisi.unites} unités (${packChoisi.prix.toLocaleString()} FC) envoyée avec capture d'écran (Réf ${refTransaction.trim().toUpperCase()}). En attente de vérification par le DG.`,
        "achat"
      );

      if (capturePreview) URL.revokeObjectURL(capturePreview);
      setCaptureFile(null);
      setCapturePreview("");
      setNumeroPayeur("");
      setRefTransaction("");
      setPaiementEnvoye(true);
      alert("✅ Demande d'abonnement et capture envoyées au DG ! Dès validation, ton abonnement sera activé.");
    } catch (err: any) {
      alert("Erreur : " + (err?.message || "Impossible d'envoyer la demande"));
    } finally {
      setLoading(false);
      setStatusText("");
    }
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
        statut: "actif",
      })
      .eq("cabine_code", cabineCode);
    await envoyerNotif("✅ Abonnement activé", `Pack de ${ajout} unités activé.`, "achat");
    alert(`✅ +${ajout} unités activées !`);
    setCodeActivation("");
    await checkAccount();
  };

  const q = search.trim().toLowerCase();
  const filtered = deposits.filter(
    d => q === "" || d.jeton.toLowerCase().includes(q) || d.nom_client.toLowerCase().includes(q)
  );
  const lampe = (s: string) => (s === "en_charge" ? "🟠 En charge" : s === "retire" ? "🟢 Retiré" : "🔴 Problème");

  if (ecran === "login") {
    return (
      <div style={{ width: "100%", maxWidth: "min(440px, 100%)", margin: "24px auto", padding: 16, boxSizing: "border-box" }}>
        <h1 style={{ fontSize: 24, marginBottom: 4 }}>⚡ Cabine Charge</h1>
        <p style={{ fontSize: 13, color: "#64748B", marginTop: 0 }}>Connecte-toi à ta cabine ou crée ton compte</p>

        <form onSubmit={handleLoginCabine} style={card("#fff", "1px solid #E2E8F0")}>
          <label>Code Cabine ou adresse Gmail</label>
          <input
            style={input}
            value={identifiantLogin}
            onChange={e => setIdentifiantLogin(e.target.value)}
            placeholder="Ex: CAB-1234 ou monmail@gmail.com"
          />
          <label>Mot de passe</label>
          <input
            style={input}
            type="password"
            value={passwordLogin}
            onChange={e => setPasswordLogin(e.target.value)}
            placeholder="Ton mot de passe"
          />
          {authError && <p style={{ color: "#DC2626", fontSize: 13, marginTop: 0 }}>{authError}</p>}
          <button type="submit" style={bigBtn("#16A34A")} disabled={authLoading}>
            {authLoading ? "Connexion..." : "🔓 Se connecter"}
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthError("");
              setEcran("recover");
            }}
            style={{ background: "none", border: "none", color: "#2563EB", fontSize: 13, cursor: "pointer", padding: 0, marginTop: 4 }}
          >
            Mot de passe oublié ? Récupérer avec Gmail
          </button>
        </form>

        <div style={{ marginTop: 14, textAlign: "center" }}>
          <button
            type="button"
            style={{ ...smallBtn, border: "2px solid #F97316", background: "#FFF7ED", fontWeight: 700 }}
            onClick={() => {
              setAuthError("");
              setEcran("register");
            }}
          >
            ➕ Créer une nouvelle cabine (5 jours d'essai gratuit)
          </button>
        </div>
      </div>
    );
  }

  if (ecran === "register") {
    return (
      <div style={{ width: "100%", maxWidth: "min(440px, 100%)", margin: "20px auto", padding: 16, boxSizing: "border-box" }}>
        <h1 style={{ fontSize: 22, marginBottom: 4 }}>🏪 Créer ma cabine</h1>
        <p style={{ fontSize: 13, color: "#64748B", marginTop: 0 }}>Renseigne tes informations et ton Gmail de récupération</p>

        <form onSubmit={handleCreerCabine} style={card("#fff", "1px solid #E2E8F0")}>
          <label>Nom *</label>
          <input style={input} value={regNom} onChange={e => setRegNom(e.target.value)} placeholder="Ex: Kapuya" />

          <label>Prénom *</label>
          <input style={input} value={regPrenom} onChange={e => setRegPrenom(e.target.value)} placeholder="Ex: Kelvin" />

          <label>Nom de votre établissement (Cabine) *</label>
          <input style={input} value={regEtablissement} onChange={e => setRegEtablissement(e.target.value)} placeholder="Ex: Cabine Charge Marché Central" />

          <label>Adresse Gmail (pour récupération mot de passe) *</label>
          <input style={input} type="email" value={regGmail} onChange={e => setRegGmail(e.target.value)} placeholder="Ex: kelvin@gmail.com" />

          <label>Mot de passe *</label>
          <input style={input} type="password" value={regPassword} onChange={e => setRegPassword(e.target.value)} placeholder="Choisis un mot de passe" />

          {authError && <p style={{ color: "#DC2626", fontSize: 13, marginTop: 0 }}>{authError}</p>}

          <button type="submit" style={bigBtn("#F97316")} disabled={authLoading}>
            {authLoading ? "Création en cours..." : "✅ Créer ma cabine"}
          </button>
          <button
            type="button"
            style={smallBtn}
            onClick={() => {
              setAuthError("");
              setEcran("login");
            }}
          >
            ← Retour à la connexion
          </button>
        </form>
      </div>
    );
  }

  if (ecran === "recover") {
    return (
      <div style={{ width: "100%", maxWidth: "min(440px, 100%)", margin: "24px auto", padding: 16, boxSizing: "border-box" }}>
        <h1 style={{ fontSize: 22, marginBottom: 4 }}>🔑 Récupération mot de passe</h1>
        <p style={{ fontSize: 13, color: "#64748B", marginTop: 0 }}>Saisis l'adresse Gmail enregistrée lors de la création de ta cabine</p>

        <form onSubmit={handleRecupererMotDePasse} style={card("#fff", "1px solid #E2E8F0")}>
          <label>Adresse Gmail enregistrée *</label>
          <input style={input} type="email" value={recGmail} onChange={e => setRecGmail(e.target.value)} placeholder="Ex: kelvin@gmail.com" />

          <label>Nouveau mot de passe *</label>
          <input style={input} type="password" value={recNewPassword} onChange={e => setRecNewPassword(e.target.value)} placeholder="Nouveau mot de passe" />

          {authError && <p style={{ color: "#DC2626", fontSize: 13, marginTop: 0 }}>{authError}</p>}

          <button type="submit" style={bigBtn("#0F172A")} disabled={authLoading}>
            {authLoading ? "Mise à jour..." : "Réinitialiser mon mot de passe"}
          </button>
          <button
            type="button"
            style={smallBtn}
            onClick={() => {
              setAuthError("");
              setEcran("login");
            }}
          >
            ← Retour à la connexion
          </button>
        </form>
      </div>
    );
  }

  if (estSuspendu) {
    return (
      <div style={{ width: "100%", maxWidth: "min(480px, 100%)", margin: "0 auto", padding: 16, textAlign: "center", boxSizing: "border-box" }}>
        <h1>⚡ Cabine Charge</h1>
        <div style={{ background: "#FEE2E2", padding: 16, borderRadius: 12 }}>
          <h2>⛔ Compte suspendu</h2>
          <p>Ton compte a été suspendu par le bureau DG. Contacte le DG pour le réactiver.</p>
          <p style={{ fontSize: 13 }}>
            Cabine : <b>{cabineCode}</b> - <b>{account?.nom_cabine}</b>
            <br />
            Tes données sont intactes.
          </p>
        </div>
        <button style={{ ...smallBtn, marginTop: 12 }} onClick={() => checkAccount()}>
          🔄 Vérifier si le DG m'a réactivé
        </button>
        <button style={{ ...smallBtn, marginTop: 8 }} onClick={seDeconnecter}>
          Se déconnecter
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

      {estBloque && tab !== "compte" && tab !== "notifs" && (
        <div style={{ background: "#FEF2F2", border: "2px solid #DC2626", padding: 12, borderRadius: 12, marginTop: 10 }}>
          <b>{essaiExpire ? "⏰ Essai terminé" : "⏰ Plus d'unités disponibles"}</b>
          <p style={{ fontSize: 13, margin: "6px 0" }}>Fais une demande d'abonnement avec la capture de ton dépôt pour débloquer les nouveaux dépôts.</p>
          <button style={bigBtn("#16A34A")} onClick={() => setTab("compte")}>
            💳 Demander un abonnement maintenant
          </button>
        </div>
      )}

      {tab !== "depot" && (
        <>
          {!account?.a_achete ? (
            <div style={{ background: joursEssaiRestants <= 1 ? "#FEE2E2" : "#DCFCE7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              🎁 <b>Essai gratuit : {joursEssaiRestants} jour(s) restant(s) sur 5</b> (Fin : {dateFinEssai})
              <br />
              🪙 {unitesRestantes} unités restantes sur {unitesTotales}
            </div>
          ) : (
            <div style={{ background: "#DCFCE7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              ✅ <b>Abonnement actif : {unitesRestantes} unités restantes</b> sur {unitesTotales} ({pctConsomme}% consommé)
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 10 }}>
            <div style={card("#FFF7ED")}>
              <b>{enCharge}</b>
              <div style={{ fontSize: 12 }}>En charge</div>
            </div>
            <div style={card("#F0FDF4")}>
              <b>{retires}</b>
              <div style={{ fontSize: 12 }}>Retirés</div>
            </div>
            <div style={card("#FEF2F2")}>
              <b>{problemes}</b>
              <div style={{ fontSize: 12 }}>Problèmes</div>
            </div>
          </div>

          <div style={{ ...card("#fff", "1px solid #E2E8F0"), marginTop: 8, display: "flex", justifyContent: "space-between" }}>
            <span>💰 Argent du jour</span>
            <b>{argentJour.toLocaleString()} FC</b>
          </div>
        </>
      )}

      {tab === "notifs" && (
        <div>
          <h2>🔔 Notifications</h2>
          {notifs.length === 0 && <p>Aucune notification.</p>}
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
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
            <button style={smallBtn} onClick={() => setTab("carnet")}>
              📕 Carnet ({problemes})
            </button>
            <button style={smallBtn} onClick={() => setTab("compte")}>
              💳 Abonnement
            </button>
          </div>

          <h3>En charge maintenant — {account?.nom_cabine}</h3>
          {deposits
            .filter(d => d.statut === "en_charge")
            .slice(0, 5)
            .map(d => (
              <div key={d.id} onClick={() => setSelected(d)} style={card("#fff", "1px solid #E2E8F0")}>
                <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}
                <div>{lampe(d.statut)} • {(d.prix || 0).toLocaleString()} FC</div>
                {d.photo1 && <img src={d.photo1} alt="" loading="lazy" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
              </div>
            ))}
        </div>
      )}

      {tab === "depot" && (
        <div>
          <h2>Nouveau dépôt</h2>
          <label>Nom du client *</label>
          <input style={input} value={nom} onChange={e => setNom(e.target.value)} placeholder="Ex: Jean" />
          <p style={{ fontSize: 13 }}>
            📦 {objets.length} objet(s) • Reste {unitesRestantes} unités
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
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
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
            + Ajouter un autre objet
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
            style={{ ...input, fontSize: 18, textAlign: "center" }}
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Tape N° Jeton ou nom"
          />
          {filtered.map(d => (
            <div key={d.id} onClick={() => setSelected(d)} style={card("#fff", "1px solid #E2E8F0")}>
              <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}
              <div>{lampe(d.statut)} • {(d.prix || 0).toLocaleString()} FC</div>
              {d.photo1 && <img src={d.photo1} alt="" loading="lazy" style={{ width: "100%", borderRadius: 8, marginTop: 6, aspectRatio: "4/3", objectFit: "cover" }} />}
            </div>
          ))}
        </div>
      )}

      {tab === "carnet" && (
        <div>
          <h2>📕 Carnet de problème</h2>
          {deposits
            .filter(d => d.statut === "probleme")
            .map(d => {
              const fiche = problemesDetails.find(p => p.deposit_id === d.id || p.jeton === d.jeton);
              return (
                <div key={d.id} style={card("#FEF2F2")}>
                  <b>Jeton N°{d.jeton}</b> • {d.type_objet} • {d.nom_client}
                  {fiche && (
                    <div style={{ fontSize: 12, marginTop: 4 }}>
                      {fiche.nom_complet && <div>Client : {fiche.nom_complet}</div>}
                      {fiche.telephone && <div>Tél : {fiche.telephone}</div>}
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
            <div key={j.id} style={card("#fff", "1px solid #E2E8F0")}>
              {new Date(j.heure).toLocaleTimeString("fr-FR")} - <b>{j.action}</b> - Jeton N°{j.jeton} - {j.type_objet} - {j.nom_client}
            </div>
          ))}
        </div>
      )}

      {tab === "compte" && (
        <div>
          <h2>Mon compte & Abonnement</h2>
          <div style={card("#FFFBEB", "1px solid #FDE68A")}>
            <b>🏪 {account?.nom_cabine || "Ma Cabine"}</b> ({cabineCode})
            <div style={{ fontSize: 13, marginTop: 4 }}>
              Gérant : <b>{account?.prenom_gerant || ""} {account?.nom_gerant || ""}</b>
              <br />
              Gmail récupération : <b>{account?.email_recuperation || "Non renseigné"}</b>
            </div>
            {!editNomCabine ? (
              <button
                style={{ ...smallBtn, marginTop: 8 }}
                onClick={() => {
                  setNomCabine(account?.nom_cabine || "");
                  setEditNomCabine(true);
                }}
              >
                ✏️ Modifier le nom de l'établissement
              </button>
            ) : (
              <div style={{ marginTop: 8 }}>
                <input style={input} value={nomCabine} onChange={e => setNomCabine(e.target.value)} />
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
            <button type="button" style={{ ...smallBtn, marginTop: 8 }} onClick={seDeconnecter}>
              🔓 Se déconnecter
            </button>
          </div>

          <h3>💳 Demander un abonnement (avec capture du dépôt)</h3>
          {packs.map(p => (
            <div
              key={p.unites}
              onClick={() => setPackChoisi(p)}
              style={{
                ...card(packChoisi?.unites === p.unites ? "#DCFCE7" : "#fff"),
                border: packChoisi?.unites === p.unites ? "2px solid #16A34A" : "1px solid #CBD5E1",
              }}
            >
              <b>
                {p.unites} unités — {Number(p.prix || 0).toLocaleString()} FC
              </b>{" "}
              {packChoisi?.unites === p.unites && "✅"}
            </div>
          ))}

          {packChoisi && (
            <div style={{ background: "#F0FDF4", padding: 14, borderRadius: 12, marginTop: 10, border: "1px solid #BBF7D0" }}>
              <h4 style={{ marginTop: 0 }}>1. Effectue le dépôt sur le numéro DG</h4>
              <div style={{ background: "#fff", padding: 12, borderRadius: 10, textAlign: "center", border: "2px dashed #16A34A", marginBottom: 10 }}>
                <div style={{ fontSize: 24, fontWeight: 800 }}>{NUMERO_DG}</div>
                <div style={{ fontSize: 12 }}>Montant : <b>{packChoisi.prix.toLocaleString()} FC</b></div>
              </div>

              <h4 style={{ marginTop: 0 }}>2. Enregistre la preuve et la capture du dépôt</h4>
              <label>Numéro qui a envoyé l'argent *</label>
              <input style={input} value={numeroPayeur} onChange={e => setNumeroPayeur(e.target.value)} placeholder="Ex: 0812345678" inputMode="tel" />

              <label>Référence SMS de transaction *</label>
              <input style={input} value={refTransaction} onChange={e => setRefTransaction(e.target.value)} placeholder="Ex: MP240123456" />

              <label style={{ ...card("#fff", "1px solid #CBD5E1"), display: "block" }}>
                📎 Capture d'écran du dépôt Mobile Money *
                <input type="file" accept="image/*" onChange={handleCapturePaiement} style={{ width: "100%", marginTop: 6 }} />
                {capturePreview && (
                  <img src={capturePreview} alt="Capture dépôt" style={{ width: "100%", borderRadius: 8, marginTop: 8, maxHeight: 260, objectFit: "contain" }} />
                )}
              </label>

              {statusText && <p style={{ fontSize: 13, color: "#1E3A8A" }}>⏳ {statusText}</p>}

              <button style={bigBtn("#16A34A")} onClick={demanderPaiement} disabled={loading}>
                {loading ? "Envoi en cours..." : "✅ ENVOYER MA DEMANDE D'ABONNEMENT"}
              </button>
            </div>
          )}

          {paiementEnvoye && (
            <div style={{ background: "#FEF3C7", padding: 10, borderRadius: 10, marginTop: 10, fontSize: 13 }}>
              🕐 Demande envoyée avec votre capture. Dès que le DG vérifie le dépôt, votre abonnement sera activé instantanément.
            </div>
          )}

          <h3 style={{ marginTop: 16 }}>Activer avec un code reçu</h3>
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

const card = (bg: string, border = "none"): any => ({
  background: bg,
  border,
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
  border: "1px solid #CBD5E1",
  margin: "6px 0 12px",
  boxSizing: "border-box",
  fontSize: 16,
  background: "#fff",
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
  border: "1px solid #CBD5E1",
  background: "#fff",
  cursor: "pointer",
  width: "100%",
  fontSize: 14,
  fontWeight: 600,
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
