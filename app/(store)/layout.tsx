import { Navbar } from "@/components/Navbar";
import { prisma } from "@/lib/prisma";

// Store data comes from MariaDB and must be resolved when the container is running,
// not while the production image is being built.
export const dynamic = "force-dynamic";

async function getConfig() {
  const config = await prisma.systemConfig.findFirst();
  return config || null;
}

export default async function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const config = await getConfig();
  
  const primary = config?.primaryColor || '#f97316';
  const secondary = config?.secondaryColor || '#9333ea';
  const theme = config?.storeTheme || "URBAN_DARK";
  const isNexo = theme === "NEXO";
  const isUrbanDark = theme === "URBAN_DARK";
  const isCleanBoutique = theme === "CLEAN_BOUTIQUE";
  const isFastNeo = theme === "FAST_NEO";

  const themeBgClass = isUrbanDark
    ? "bg-[#080a0f] text-white"
    : isCleanBoutique
    ? "bg-[#f6f3ee] text-stone-900"
    : isFastNeo
    ? "bg-slate-50 text-slate-900"
    : isNexo
    ? "theme-nexo bg-neutral-50"
    : "theme-original bg-neutral-50";

  return (
    <div
      className={`store-shell flex flex-col min-h-screen relative ${themeBgClass}`}
      data-store-theme={theme.toLowerCase()}
    >
      <style dangerouslySetInnerHTML={{__html: `
        :root {
          --brand-primary: ${primary};
          --brand-secondary: ${secondary};
        }
        
        /* Overrides for orange (Primary) */
        .bg-orange-50 { background-color: color-mix(in srgb, var(--brand-primary) 10%, white) !important; }
        .bg-orange-100 { background-color: color-mix(in srgb, var(--brand-primary) 20%, white) !important; }
        .bg-orange-500, .bg-orange-600, .hover\\:bg-orange-600:hover { background-color: var(--brand-primary) !important; }
        .text-orange-500, .text-orange-600 { color: var(--brand-primary) !important; }
        .border-orange-200, .border-orange-300, .border-orange-500 { border-color: var(--brand-primary) !important; }
        .ring-orange-500 { --tw-ring-color: var(--brand-primary) !important; }
        .shadow-orange-500\\/20, .shadow-orange-500\\/30, .shadow-[0_0_100px_rgba(249,115,22,0.4)] { 
            box-shadow: 0 10px 15px -3px color-mix(in srgb, var(--brand-primary) 30%, transparent) !important; 
        }

        /* Overrides for purple (Secondary) */
        .bg-purple-50 { background-color: color-mix(in srgb, var(--brand-secondary) 10%, white) !important; }
        .bg-purple-100 { background-color: color-mix(in srgb, var(--brand-secondary) 20%, white) !important; }
        .bg-purple-600, .bg-purple-700, .hover\\:bg-purple-700:hover { background-color: var(--brand-secondary) !important; }
        .text-purple-600, .text-purple-700, .text-purple-800 { color: var(--brand-secondary) !important; }
        .border-purple-200, .border-purple-400 { border-color: var(--brand-secondary) !important; }
        .ring-purple-600 { --tw-ring-color: var(--brand-secondary) !important; }
        
        .bg-brand-primary { background-color: var(--brand-primary) !important; }
      `}} />
      
      {/* Background with optional blur */}
      {config?.backgroundUrl && (
         <div className="fixed inset-0 z-[-1] pointer-events-none">
            <img src={config.backgroundUrl} alt="bg" className={`w-full h-full object-cover ${config.backgroundBlur ? 'blur-md backdrop-blur-md opacity-80' : 'opacity-100'}`} />
         </div>
      )}
      
      <Navbar config={config} />
      <main className="store-main flex-1 w-full">
        {children}
      </main>
      <footer
        className={`store-footer w-full py-6 mt-12 border-t ${
          isUrbanDark
            ? "bg-[#060810] text-slate-600 border-slate-800/50"
            : isCleanBoutique
            ? "bg-[#f0ede6] text-stone-500 border-stone-300/50"
            : isFastNeo
            ? "bg-white text-slate-400 border-slate-200"
            : "bg-white text-muted-foreground border-slate-200"
        }`}
      >
        <div className="container max-w-7xl mx-auto px-4 text-center text-xs font-bold">
          <p>&copy; {new Date().getFullYear()} {config?.appName || 'BeatsBurgers'} Online. Todos los derechos reservados.</p>
        </div>
      </footer>
    </div>
  );
}
