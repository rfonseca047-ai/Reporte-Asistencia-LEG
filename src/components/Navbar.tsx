import React from 'react';
import { Upload, UserCheck } from 'lucide-react';

interface NavbarProps {
  onOpenUpload: () => void;
  onOpenAbsence?: () => void;
  onExportXLSX?: () => void;
  onCopyShareLink?: () => void;
  onCopyGoogleSheets?: () => void;
  copied?: boolean;
  linkCopied?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenUpload }) => {
  return (
    <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-30 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* EN EL ENCABEZADO SOLO EL TITULO */}
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-900/40 shrink-0">
              <UserCheck className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-base sm:text-xl font-black tracking-wider text-white uppercase select-none">
              CONTROL DE ASISTENCIA GRANT´S
            </h1>
          </div>

          {/* Botón de Subir Fotos */}
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 shadow-md shadow-emerald-900/40 transition-all hover:scale-[1.02]"
            >
              <Upload className="w-4 h-4" />
              <span>Subir Fotos</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
