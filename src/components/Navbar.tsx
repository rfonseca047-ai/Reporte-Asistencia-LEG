import React from 'react';
import { UserCheck, ShieldCheck, Users, LogOut, ClipboardList } from 'lucide-react';

interface NavbarProps {
  activeRoute: '/' | '/corzo';
  onNavigate: (url: string) => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeRoute,
  onNavigate,
  onLogout,
}) => {
  return (
    <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-30 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* App Title */}
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-900/40 shrink-0">
              <UserCheck className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-base sm:text-xl font-black tracking-wider text-white uppercase select-none">
              {activeRoute === '/corzo'
                ? 'CONTROL DE ASISTENCIA — CORZO'
                : 'CONTROL DE ASISTENCIA GRANT´S'}
            </h1>
          </div>

          {/* Navigation Links (Admin Panels + Casetas de Oficiales por Predio + Salir) */}
          <nav className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                activeRoute === '/'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Gerencia</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/corzo')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                activeRoute === '/corzo'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Corzo</span>
            </button>

            <span className="hidden md:inline-block h-5 w-px bg-slate-700 mx-0.5" aria-hidden="true" />

            {[1, 2, 3].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onNavigate(`/oficial?predio=${num}`)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-emerald-700 text-emerald-300 hover:text-white border border-slate-700 transition-colors"
                title={`Abrir vista de Oficial en Caseta Predio ${num}`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Predio {num}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-950/70 hover:bg-rose-800 text-rose-200 hover:text-white border border-rose-800/70 transition-colors"
              title="Bloquear panel de administrador"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
};
