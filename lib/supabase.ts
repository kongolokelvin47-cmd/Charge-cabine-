import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export type Deposit = {
  id: string;
  cabine_code: string;
  nom_client: string;
  jeton: string;
  type_objet: string;
  prix: number;
  photo1?: string;
  photo2?: string;
  statut: "en_charge" | "retire" | "probleme";
  heure_depot: string;
  heure_retrait?: string;
};
