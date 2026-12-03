import { Camera, Map as MapIcon, Route, ShieldCheck } from 'lucide-react';
import type { ActiveTab } from '../types/tahoe';

interface MobileNavBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  camCount: number;
  simulatorActive: boolean;
}

const TABS: { id: ActiveTab; label: string; icon: typeof Route }[] = [
  { id: 'routes', label: 'Routes', icon: Route },
  { id: 'cams', label: 'Cams', icon: Camera },
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'prep', label: 'Prep', icon: ShieldCheck },
];

export function MobileNavBar({
  activeTab,
  onSelectTab,
  camCount,
  simulatorActive,
}: MobileNavBarProps) {
  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="grid grid-cols-4 px-2 py-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mobile-tab-${tab.id}`}
              onClick={() => onSelectTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-14 flex-col items-center justify-center rounded-lg py-1.5 text-xs font-bold transition ${
                active
                  ? 'text-sky-300 bg-sky-500/10'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-5 w-5 mb-0.5" />
              <span>{tab.label}</span>
              {tab.id === 'cams' && camCount > 0 && (
                <span className="absolute top-1 right-3 rounded-full bg-slate-800 px-1 text-[0.625rem] font-bold text-sky-300">
                  {camCount}
                </span>
              )}
              {tab.id === 'prep' && simulatorActive && (
                <span className="absolute top-1.5 right-4 h-2 w-2 rounded-full bg-amber-400" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
