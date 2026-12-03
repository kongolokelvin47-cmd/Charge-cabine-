import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Cabine Charge",
  description: "Gestion des dépôts de cabine de charge",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F97316",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <style>{`
          * { box-sizing: border-box; }
          html, body {
            margin: 0;
            padding: 0;
            background: #F8FAFC;
            font-family: system-ui, -apple-system, sans-serif;
            -webkit-text-size-adjust: 100%;
          }
          img { max-width: 100%; height: auto; display: block; }
          input, textarea, button { font-size: 16px; }
          /* Évite le zoom auto sur iPhone quand on tape */
          
          /* === TÉLÉPHONE PETIT : 320px à 380px === */
          @media (max-width: 380px) {
            h1 { font-size: 19px !important; }
            h2 { font-size: 17px !important; }
          }

          /* === TABLETTE : 481px à 900px === */
          @media (min-width: 481px) and (max-width: 900px) {
            body { background: #E2E8F0; }
          }

          /* === PC : +900px === */
          @media (min-width: 901px) {
            body { background: #E2E8F0; }
          }
        `}</style>
      </body>
    </html>
  );
}
