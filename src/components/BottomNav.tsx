import React, { useRef, useState } from 'react';
import { NavTab } from '../types';
import { Home, CheckSquare, Sparkles, BookOpen } from 'lucide-react';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onLongPressHome?: () => void;
  unreadLogsCount?: number;
}

const LONG_PRESS_DURATION_MS = 420;

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  onLongPressHome
}) => {
  const [isHoldingHome, setIsHoldingHome] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const tabs: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Routine', icon: <Home className="w-5 h-5" /> },
    { id: 'checklist', label: 'Checklist', icon: <CheckSquare className="w-5 h-5" /> },
    { id: 'lookmaxing', label: 'Glow-Up', icon: <Sparkles className="w-5 h-5" /> },
    { id: 'note', label: 'Note', icon: <BookOpen className="w-5 h-5" /> }
  ];

  const cancelHomeHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHoldingHome(false);
  };

  const handleHomePointerDown = () => {
    cancelHomeHold();
    longPressFiredRef.current = false;
    setIsHoldingHome(true);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      longPressFiredRef.current = true;
      setIsHoldingHome(false);
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore vibration errors
      }
      onLongPressHome?.();
    }, LONG_PRESS_DURATION_MS);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 glass border-t border-white/10 px-3 py-2 max-w-md mx-auto">
      <div className="flex items-center justify-around">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const isHome = tab.id === 'home';
          return (
            <button
              key={tab.id}
              type="button"
              onPointerDown={isHome ? handleHomePointerDown : undefined}
              onPointerUp={isHome ? cancelHomeHold : undefined}
              onPointerLeave={isHome ? cancelHomeHold : undefined}
              onPointerCancel={isHome ? cancelHomeHold : undefined}
              onContextMenu={isHome ? (e) => e.preventDefault() : undefined}
              onClick={() => {
                if (isHome && longPressFiredRef.current) {
                  longPressFiredRef.current = false;
                  return;
                }
                onSelectTab(tab.id);
              }}
              aria-label={
                isHome
                  ? 'Routine (tieni premuto per Routine Settimanale e Tempo Libero)'
                  : tab.label
              }
              className={`relative flex flex-col items-center justify-center py-1.5 px-3 rounded-2xl transition-all duration-150 min-w-[68px] min-h-[48px] select-none cursor-pointer ${
                isHome && isHoldingHome
                  ? 'scale-95 bg-[#00FFD1]/25 text-[#00FFD1] border border-[#00FFD1]/60 shadow-neon'
                  : isActive
                  ? 'text-cyan-300 font-bold bg-[#00FFD1]/10 border border-[#00FFD1]/30 shadow-neon'
                  : 'text-gray-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              {isHome && isHoldingHome && (
                <span className="absolute inset-x-2 top-0.5 h-0.5 rounded-full bg-[#00FFD1] animate-in fade-in duration-100" />
              )}
              <div className="relative">
                {tab.icon}
                {isActive && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-neon shadow-neon" />
                )}
              </div>
              <span className="text-[10px] mt-1 font-semibold tracking-wider uppercase">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
