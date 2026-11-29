import React, { useState, useEffect } from 'react';
import { NavTab, LogEntry } from './types';
import { logger } from './utils/logger';
import { storageHelper } from './utils/storage';
import { shavingPhotoDb } from './utils/shavingPhotoDb';
import { initCloudSync } from './utils/cloudSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderBar } from './components/HeaderBar';
import { BottomNav } from './components/BottomNav';
import { DebugConsole } from './components/DebugConsole';
import { HomeRoutineTab } from './components/tabs/HomeRoutineTab';
import { DailyChecklistTab } from './components/tabs/DailyChecklistTab';
import { LookmaxingTab } from './components/tabs/LookmaxingTab';
import { NoteTab } from './components/tabs/NoteTab';
import { scrollToTop } from './utils/scrollHelper';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [streak, setStreak] = useState<number>(() => storageHelper.getStreak());
  const [dataRefreshKey, setDataRefreshKey] = useState<number>(0);
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false);
  const [logs, setLogs] = useState<LogEntry[]>(() => logger.getLogs());

  // Initialize offline-first Firebase cloud sync
  useEffect(() => {
    initCloudSync({
      getAllSessions: () => shavingPhotoDb.getAllSessions(),
      importSessions: (sessions) => shavingPhotoDb.importSessions(sessions),
      deleteSession: (id) => shavingPhotoDb.deleteSession(id)
    });
  }, []);

  // Sync streak when remote updates or manual restores arrive
  useEffect(() => {
    const syncStreak = () => {
      setStreak(storageHelper.getStreak());
    };
    window.addEventListener('glowup-data-restored', syncStreak);
    window.addEventListener('storage', syncStreak);
    return () => {
      window.removeEventListener('glowup-data-restored', syncStreak);
      window.removeEventListener('storage', syncStreak);
    };
  }, []);

  // Subscribe to live log updates
  useEffect(() => {
    const unsubscribe = logger.subscribe((updatedLogs) => {
      setLogs(updatedLogs);
    });
    return unsubscribe;
  }, []);

  // Sync streak & scroll to top when changing tab
  useEffect(() => {
    const current = storageHelper.getStreak();
    setStreak(current);
    scrollToTop();
  }, [activeTab]);

  const handleDataRestored = () => {
    setStreak(storageHelper.getStreak());
    setDataRefreshKey((prev) => prev + 1);
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#0B0F17] text-white flex justify-center selection:bg-[#00FFD1] selection:text-black">
        {/* Mobile Frame Container */}
        <div className="w-full max-w-md min-h-screen bg-[#0B0F17] border-x border-white/10 shadow-2xl flex flex-col relative overflow-x-hidden">
          {/* Header */}
          <HeaderBar streak={streak} dataRefreshKey={dataRefreshKey} />

          {/* Main Content Area */}
          <main className="flex-1 px-4 py-2">
            {activeTab === 'home' && <HomeRoutineTab onDataRestored={handleDataRestored} />}
            {activeTab === 'checklist' && <DailyChecklistTab key={dataRefreshKey} />}
            {activeTab === 'lookmaxing' && <LookmaxingTab key={dataRefreshKey} />}
            {activeTab === 'note' && <NoteTab key={dataRefreshKey} />}
          </main>

          {/* Bottom Navigation */}
          <BottomNav
            activeTab={activeTab}
            onSelectTab={setActiveTab}
          />

          {/* Live Debug Console Modal */}
          <DebugConsole
            isOpen={isConsoleOpen}
            onClose={() => setIsConsoleOpen(false)}
            logs={logs}
            onClear={() => logger.clear()}
          />
        </div>
      </div>
    </ErrorBoundary>
  );
}
