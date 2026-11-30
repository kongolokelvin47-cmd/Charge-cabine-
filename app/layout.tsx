export const metadata = {
  title: "Cabine Charge",
  description: "PWA pour cabines de charge",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, fontFamily: "system-ui", background: "#F8FAFC" }}>
        {children}
      </body>
    </html>
  );
}
