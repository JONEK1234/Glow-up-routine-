import React, { useState, useEffect, useMemo } from 'react';
import { storageHelper } from '../../utils/storage';
import { notifyAppDataUpdated } from '../../utils/fullAppBackup';
import {
  getTodayLocalIso,
  addDaysIso,
  diffDaysIso,
  getDayOfWeekFromIso,
  formatFullDateIt,
  formatShortDateIt,
  calcMonthsWeeksDaysRemaining,
  formatBreakdownItalian
} from '../../utils/habitTracker';
import {
  Pill,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Sun,
  Sunset,
  Moon,
  Clock,
  Calendar,
  FileImage,
  ListChecks,
  Maximize2,
  X,
  Droplets
} from 'lucide-react';

type CuraSubView = 'giorno' | 'schema';
type MedsDayRecord = Record<string, boolean | string>;

const MONTELUKAST_END_ISO = '2027-07-01';
const RYAB_DURATION_DAYS = 30;

export const ChecklistCuraSection: React.FC = () => {
  const todayIso = getTodayLocalIso();

  const [curaView, setCuraView] = useState<CuraSubView>('giorno');
  const [activeDateIso, setActiveDateIso] = useState<string>(todayIso);
  const [medsHistory, setMedsHistory] = useState<Record<string, MedsDayRecord>>(() =>
    storageHelper.getMedsHistory()
  );
  const [ryabStartIso, setRyabStartIso] = useState<string>(() =>
    storageHelper.getRyabStartDate()
  );
  const [showZoomPhoto, setShowZoomPhoto] = useState(false);
  const [photoLoadError, setPhotoLoadError] = useState(false);

  // Sync on backup restore or external storage change
  useEffect(() => {
    const sync = () => {
      setMedsHistory(storageHelper.getMedsHistory());
      setRyabStartIso(storageHelper.getRyabStartDate());
    };
    window.addEventListener('glowup-data-restored', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('glowup-data-restored', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Meds changes are persisted explicitly on user actions

  const handleRyabStartChange = (nextIso: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextIso)) return;
    setRyabStartIso(nextIso);
    storageHelper.saveRyabStartDate(nextIso);
    notifyAppDataUpdated();
  };

  const dow = getDayOfWeekFromIso(activeDateIso);
  const isWeekend = dow === 0 || dow === 6; // Sabato (6) o Domenica (0)
  const isViewingToday = activeDateIso === todayIso;
  const dayRecord: MedsDayRecord = medsHistory[activeDateIso] || {};

  const redSprayTarget = isWeekend ? 5 : 3;
  const greenSprayTarget = isWeekend ? 2 : 0;

  const toggleBoolKey = (key: string) => {
    if (activeDateIso > todayIso) return;
    setMedsHistory((prev) => {
      const prevDay = prev[activeDateIso] || {};
      const nextVal = !Boolean(prevDay[key]);
      const next = {
        ...prev,
        [activeDateIso]: {
          ...prevDay,
          [key]: nextVal
        }
      };
      storageHelper.saveMedsHistory(next);
      return next;
    });
  };

  const toggleMontelukast = (slot: 'pomeriggio' | 'sera') => {
    if (activeDateIso > todayIso) return;
    setMedsHistory((prev) => {
      const prevDay = prev[activeDateIso] || {};
      const currentSlot = prevDay.montelukast_slot;
      const nextSlot = currentSlot === slot ? '' : slot;
      const next = {
        ...prev,
        [activeDateIso]: {
          ...prevDay,
          montelukast_slot: nextSlot
        }
      };
      storageHelper.saveMedsHistory(next);
      return next;
    });
  };

  const resetActiveDay = () => {
    setMedsHistory((prev) => {
      const next = { ...prev };
      delete next[activeDateIso];
      storageHelper.saveMedsHistory(next);
      return next;
    });
  };

  // Ryab Map 30 consecutive days status
  const ryabDayNumber = diffDaysIso(ryabStartIso, activeDateIso) + 1;
  const ryabEnded = ryabDayNumber > RYAB_DURATION_DAYS;
  const ryabNotStartedYet = ryabDayNumber < 1;
  const ryabClampedDay = Math.max(0, Math.min(RYAB_DURATION_DAYS, ryabDayNumber));
  const ryabProgressPct = Math.round((ryabClampedDay / RYAB_DURATION_DAYS) * 100);

  // Montelukast end countdown (to 01/07/2027)
  const montelukastCountdown = useMemo(
    () => calcMonthsWeeksDaysRemaining(todayIso, MONTELUKAST_END_ISO),
    [todayIso]
  );

  // Counts for the selected date
  const redCount = Array.from({ length: redSprayTarget }, (_, i) => i + 1).filter((idx) =>
    Boolean(dayRecord[`spray_rosso_${idx}`])
  ).length;
  const greenCount = Array.from({ length: greenSprayTarget }, (_, i) => i + 1).filter((idx) =>
    Boolean(dayRecord[`spray_verde_${idx}`])
  ).length;

  const montelukastSlot =
    dayRecord.montelukast_slot === 'pomeriggio' || dayRecord.montelukast_slot === 'sera'
      ? dayRecord.montelukast_slot
      : '';

  const doseChecks: boolean[] = [
    Boolean(dayRecord.brexkort_mattina),
    Boolean(dayRecord.symbicort_mattina),
    Boolean(dayRecord.ryab_mattina),
    Boolean(dayRecord.ryab_pomeriggio),
    Boolean(dayRecord.brexkort_sera),
    Boolean(dayRecord.symbicort_sera),
    Boolean(montelukastSlot)
  ];

  const totalActions = doseChecks.length + redSprayTarget + greenSprayTarget;
  const completedActions =
    doseChecks.filter(Boolean).length + redCount + greenCount;
  const dayPercent = totalActions > 0 ? Math.round((completedActions / totalActions) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Cura Header & Internal Switcher (Ordine del Giorno vs Schema & Foto) */}
      <div className="p-4 rounded-3xl bg-[#15181E] border border-white/10 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Pill className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="text-sm font-extrabold text-white">Checklist Cura & Terapia</h2>
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Ordine cronologico giornaliero · separato dalle abitudini
            </p>
          </div>

          <span
            className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold shrink-0 border ${
              isWeekend
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
            }`}
          >
            {isWeekend ? 'Sab – Dom' : 'Lun – Ven'}
          </span>
        </div>

        {/* Sub-view switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/50 border border-white/10">
          <button
            type="button"
            onClick={() => setCuraView('giorno')}
            className={`min-h-[38px] px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              curaView === 'giorno'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5 shrink-0" />
            <span>Ordine del Giorno</span>
          </button>

          <button
            type="button"
            onClick={() => setCuraView('schema')}
            className={`min-h-[38px] px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              curaView === 'schema'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <FileImage className="w-3.5 h-3.5 shrink-0" />
            <span>Schema & Foto</span>
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* SUB-VIEW 1: ORDINE DEL GIORNO (MATTINA -> POMERIGGIO -> SERA)      */}
      {/* ================================================================= */}
      {curaView === 'giorno' && (
        <div className="space-y-4">
          {/* Date Selector & Daily Progress */}
          <div className="p-4 rounded-3xl bg-[#15181E] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveDateIso(addDaysIso(activeDateIso, -1))}
                  aria-label="Giorno precedente cura"
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="min-w-0 px-1">
                  <div className="text-xs font-bold text-white truncate">
                    {formatFullDateIt(activeDateIso)}
                  </div>
                  <div
                    className={`text-[11px] font-semibold truncate ${
                      isWeekend ? 'text-emerald-300' : 'text-sky-300'
                    }`}
                  >
                    {isWeekend
                      ? 'Schema Sabato - Domenica (5 Rossi + 2 Verdi)'
                      : 'Schema Lunedì - Venerdì (3 Spray Rossi)'}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isViewingToday}
                  onClick={() => setActiveDateIso(addDaysIso(activeDateIso, 1))}
                  aria-label="Giorno successivo cura"
                  className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center shrink-0 ${
                    isViewingToday
                      ? 'bg-white/[0.02] border-white/5 text-gray-600 cursor-not-allowed'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-200 cursor-pointer'
                  }`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!isViewingToday && (
                  <button
                    type="button"
                    onClick={() => setActiveDateIso(todayIso)}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold cursor-pointer"
                  >
                    Oggi
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetActiveDay}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-300 cursor-pointer"
                  title="Azzera dosi di questo giorno"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Overall Daily Progress Bar */}
            <div className="p-3 rounded-2xl bg-black/45 border border-white/5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-300 font-medium">Terapia del giorno</span>
                <span className="font-extrabold text-white tabular-nums">
                  {completedActions} / {totalActions} ({dayPercent}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    dayPercent === 100
                      ? 'bg-emerald-400'
                      : isWeekend
                      ? 'bg-emerald-500'
                      : 'bg-sky-500'
                  }`}
                  style={{ width: `${dayPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* =============================================================== */}
          {/* 1. CONTATORE SPRAY GIORNALIERO (LUN-VEN 3 ROSSI / SAB-DOM 5+2) */}
          {/* =============================================================== */}
          <div
            className={`p-4 rounded-3xl border space-y-3 ${
              isWeekend
                ? 'bg-emerald-950/20 border-emerald-500/30'
                : 'bg-sky-950/20 border-sky-500/30'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-rose-400 shrink-0" />
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                    Spray del Giorno
                  </h3>
                  <p className="text-[11px] text-gray-300">
                    {isWeekend
                      ? 'Sabato - Domenica: 5 spruzzi Spray Rosso + 2 spruzzi Spray Verde'
                      : 'Lunedì - Venerdì: 3 spruzzi totali al giorno (come segnato)'}
                  </p>
                </div>
              </div>
            </div>

            {/* Spray Rosso Row */}
            <div className="p-3 rounded-2xl bg-black/40 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-300">SPRAY ROSSO</span>
                <span className="text-xs font-extrabold text-white tabular-nums">
                  {redCount} / {redSprayTarget} spruzzi
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: redSprayTarget }, (_, i) => i + 1).map((idx) => {
                  const key = `spray_rosso_${idx}`;
                  const checked = Boolean(dayRecord[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleBoolKey(key)}
                      className={`min-h-[44px] rounded-xl border-2 font-extrabold text-xs flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 ${
                        checked
                          ? 'bg-rose-500 border-rose-300 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)]'
                          : 'bg-rose-950/30 border-rose-500/35 text-rose-200 hover:border-rose-400'
                      }`}
                    >
                      {checked ? <Check className="w-4 h-4 stroke-[3]" /> : <span>#{idx}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Spray Verde Row (solo Sabato - Domenica) */}
            {isWeekend && (
              <div className="p-3 rounded-2xl bg-black/40 border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300">SPRAY VERDE</span>
                  <span className="text-xs font-extrabold text-white tabular-nums">
                    {greenCount} / {greenSprayTarget} spruzzi
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: greenSprayTarget }, (_, i) => i + 1).map((idx) => {
                    const key = `spray_verde_${idx}`;
                    const checked = Boolean(dayRecord[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleBoolKey(key)}
                        className={`min-h-[44px] rounded-xl border-2 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                          checked
                            ? 'bg-emerald-500 border-emerald-300 text-white shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                            : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-200 hover:border-emerald-400'
                        }`}
                      >
                        {checked ? (
                          <Check className="w-4 h-4 stroke-[3]" />
                        ) : (
                          <span>Spruzzo Verde #{idx}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* =============================================================== */}
          {/* 2. MATTINA (IN ORDINE ESATTO: BREXKORT -> SYMBICORT -> RYAB MAP) */}
          {/* =============================================================== */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <Sun className="w-4 h-4 text-amber-300" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                  1 · Mattina (in ordine)
                </h3>
              </div>
              <span className="text-[11px] font-bold text-gray-400 tabular-nums">
                {[dayRecord.brexkort_mattina, dayRecord.symbicort_mattina, dayRecord.ryab_mattina].filter(
                  Boolean
                ).length}{' '}
                / 3
              </span>
            </div>

            <MedDoseRow
              step="1°"
              title="BREXKORT"
              dosage="MATTINA: 2 inalazioni per narice"
              checked={Boolean(dayRecord.brexkort_mattina)}
              onToggle={() => toggleBoolKey('brexkort_mattina')}
              accent="amber"
            />

            <MedDoseRow
              step="2°"
              title="SYMBICORT SPRAY"
              dosage="MATTINA: 2 applicazioni per bocca"
              checked={Boolean(dayRecord.symbicort_mattina)}
              onToggle={() => toggleBoolKey('symbicort_mattina')}
              accent="amber"
            />

            <MedDoseRow
              step="3°"
              title="RYAB MAP"
              dosage="1 compressa MATTINA"
              badgeText={
                ryabNotStartedYet
                  ? 'Non ancora iniziato'
                  : ryabEnded
                  ? 'Ciclo 30gg concluso'
                  : `Giorno ${ryabDayNumber} / 30`
              }
              checked={Boolean(dayRecord.ryab_mattina)}
              onToggle={() => toggleBoolKey('ryab_mattina')}
              accent="amber"
            />
          </div>

          {/* =============================================================== */}
          {/* 3. POMERIGGIO (RYAB MAP + OPZIONE MONTELUKAST)                   */}
          {/* =============================================================== */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <Sunset className="w-4 h-4 text-orange-300" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-orange-200">
                  2 · Pomeriggio
                </h3>
              </div>
              <span className="text-[11px] font-bold text-gray-400 tabular-nums">
                {(dayRecord.ryab_pomeriggio ? 1 : 0) + (montelukastSlot === 'pomeriggio' ? 1 : 0)} /{' '}
                {montelukastSlot === 'sera' ? 1 : 2}
              </span>
            </div>

            <MedDoseRow
              step="3°"
              title="RYAB MAP"
              dosage="1 compressa POMERIGGIO"
              badgeText={
                ryabNotStartedYet
                  ? 'Non ancora iniziato'
                  : ryabEnded
                  ? 'Ciclo 30gg concluso'
                  : `Giorno ${ryabDayNumber} / 30`
              }
              checked={Boolean(dayRecord.ryab_pomeriggio)}
              onToggle={() => toggleBoolKey('ryab_pomeriggio')}
              accent="orange"
            />

            {/* Montelukast - Afternoon option */}
            <MontelukastRow
              currentSlot={montelukastSlot}
              rowSlot="pomeriggio"
              onToggle={() => toggleMontelukast('pomeriggio')}
            />
          </div>

          {/* =============================================================== */}
          {/* 4. SERA (BREXKORT -> SYMBICORT -> MONTELUKAST SE NON PRESO POM.)  */}
          {/* =============================================================== */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <Moon className="w-4 h-4 text-indigo-300" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-200">
                  3 · Sera (in ordine)
                </h3>
              </div>
              <span className="text-[11px] font-bold text-gray-400 tabular-nums">
                {(dayRecord.brexkort_sera ? 1 : 0) +
                  (dayRecord.symbicort_sera ? 1 : 0) +
                  (montelukastSlot === 'sera' ? 1 : 0)}{' '}
                / {montelukastSlot === 'pomeriggio' ? 2 : 3}
              </span>
            </div>

            <MedDoseRow
              step="1°"
              title="BREXKORT"
              dosage="SERA: 1 inalazione per narice"
              checked={Boolean(dayRecord.brexkort_sera)}
              onToggle={() => toggleBoolKey('brexkort_sera')}
              accent="indigo"
            />

            <MedDoseRow
              step="2°"
              title="SYMBICORT SPRAY"
              dosage="SERA: 2 applicazioni per bocca"
              checked={Boolean(dayRecord.symbicort_sera)}
              onToggle={() => toggleBoolKey('symbicort_sera')}
              accent="indigo"
            />

            <MontelukastRow
              currentSlot={montelukastSlot}
              rowSlot="sera"
              onToggle={() => toggleMontelukast('sera')}
            />
          </div>

          {/* =============================================================== */}
          {/* 5. PROMEMORIA DURATE CURE (RYAB MAP 30 GG + MONTELUKAST 2027)   */}
          {/* =============================================================== */}
          <div className="p-4 rounded-3xl bg-[#15181E] border border-white/10 space-y-3.5">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Durata Cure & Scadenze
              </h3>
            </div>

            {/* RYAB MAP 30 days card */}
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-amber-200">
                    RYAB MAP · 30 giorni consecutivi
                  </div>
                  <div className="text-[11px] text-amber-100/80">
                    {ryabNotStartedYet
                      ? `Inizio programmato il ${formatShortDateIt(ryabStartIso)}`
                      : ryabEnded
                      ? 'Hai superato i 30 giorni consecutivi dalla data di inizio.'
                      : `Giorno ${ryabDayNumber} di 30 · restano ${RYAB_DURATION_DAYS - ryabDayNumber} giorni`}
                  </div>
                </div>
                <span className="text-sm font-black text-amber-300 tabular-nums shrink-0">
                  {ryabClampedDay}/30
                </span>
              </div>

              <div className="h-2 rounded-full bg-black/40 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${ryabProgressPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-amber-400/20">
                <label
                  htmlFor="ryab-start-date"
                  className="text-[11px] text-amber-100/80 font-medium flex items-center gap-1"
                >
                  <Calendar className="w-3.5 h-3.5 text-amber-300" />
                  <span>Data inizio Ryab Map:</span>
                </label>
                <input
                  id="ryab-start-date"
                  type="date"
                  value={ryabStartIso}
                  onChange={(e) => handleRyabStartChange(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-black/50 border border-amber-400/35 text-xs text-white focus:outline-none focus:border-amber-300"
                />
              </div>
            </div>

            {/* MONTELUKAST until 01/07/2027 */}
            <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-400/30 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-sky-200">
                  MONTELUKAST · Fino al 01/07/2027
                </span>
                <span className="text-[11px] font-bold text-sky-300 tabular-nums shrink-0">
                  {montelukastCountdown.totalDays} gg
                </span>
              </div>
              <p className="text-[11px] text-gray-300">
                Pomeriggio o Sera (1 al giorno) · Mancano{' '}
                <span className="font-bold text-white">
                  {formatBreakdownItalian(montelukastCountdown)}
                </span>{' '}
                al 1 Luglio 2027.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 2: SCHEMA COMPLETO SETTIMANALE & FOTO ORIGINALE           */}
      {/* ================================================================= */}
      {curaView === 'schema' && (
        <div className="space-y-4">
          {/* Lunedì - Venerdì Schema Card */}
          <div className="p-4 rounded-3xl bg-sky-950/25 border border-sky-400/35 space-y-2.5">
            <div className="flex items-center justify-between border-b border-sky-400/20 pb-2">
              <h3 className="text-sm font-extrabold text-sky-200">LUNEDÌ - VENERDÌ</h3>
              <span className="text-[11px] font-bold text-sky-300">Giorni Feriali</span>
            </div>

            <div className="p-2.5 rounded-xl bg-black/35 border border-white/10 text-xs">
              <span className="font-extrabold text-rose-300">SPRAY ROSSO:</span>{' '}
              <span className="text-white">3 spruzzi totali al giorno (come segnato)</span>
            </div>

            <div className="space-y-2 text-xs">
              <SchemaStepRow
                order="1"
                name="BREXKORT"
                lines={['MATTINA: 2 inalazioni per narice', 'SERA: 1 inalazione per narice']}
              />
              <SchemaStepRow
                order="2"
                name="SYMBICORT SPRAY"
                lines={['MATTINA: 2 applicazioni per bocca', 'SERA: 2 applicazioni per bocca']}
              />
              <SchemaStepRow
                order="3"
                name="RYAB MAP"
                lines={['1 compressa MATTINA', '1 compressa POMERIGGIO']}
              />
              <SchemaStepRow
                order="4"
                name="MONTELUKAST"
                lines={['Pomeriggio o Sera (fino al 01/07/2027)']}
              />
            </div>
          </div>

          {/* Sabato - Domenica Schema Card */}
          <div className="p-4 rounded-3xl bg-emerald-950/25 border border-emerald-400/35 space-y-2.5">
            <div className="flex items-center justify-between border-b border-emerald-400/20 pb-2">
              <h3 className="text-sm font-extrabold text-emerald-200">SABATO - DOMENICA</h3>
              <span className="text-[11px] font-bold text-emerald-300">Weekend</span>
            </div>

            <div className="p-2.5 rounded-xl bg-black/35 border border-white/10 text-xs">
              <span className="font-extrabold text-rose-300">SPRAY ROSSO: 5 spruzzi</span>{' '}
              <span className="text-white font-bold">+</span>{' '}
              <span className="font-extrabold text-emerald-300">SPRAY VERDE: 2 spruzzi</span>
            </div>

            <div className="space-y-2 text-xs">
              <SchemaStepRow
                order="1"
                name="BREXKORT"
                lines={['MATTINA: 2 inalazioni per narice', 'SERA: 1 inalazione per narice']}
              />
              <SchemaStepRow
                order="2"
                name="SYMBICORT SPRAY"
                lines={['MATTINA: 2 applicazioni per bocca', 'SERA: 2 applicazioni per bocca']}
              />
              <SchemaStepRow
                order="3"
                name="RYAB MAP"
                lines={['1 compressa MATTINA', '1 compressa POMERIGGIO']}
              />
              <SchemaStepRow
                order="4"
                name="MONTELUKAST"
                lines={['Pomeriggio o Sera (fino al 01/07/2027)']}
              />
            </div>
          </div>

          {/* Yellow Rule Card matching photo */}
          <div className="p-3.5 rounded-2xl bg-amber-400 text-black flex items-center gap-2.5 shadow-sm">
            <Clock className="w-5 h-5 shrink-0 stroke-[2.5]" />
            <div className="text-xs font-extrabold leading-snug">
              RYAB MAP: Assumere per 30 giorni consecutivi.
            </div>
          </div>

          {/* Embedded Original Photo */}
          <div className="p-3.5 rounded-3xl bg-[#15181E] border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Foto Schema Originale</span>
              {!photoLoadError && (
                <button
                  type="button"
                  onClick={() => setShowZoomPhoto(true)}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-200 flex items-center gap-1 cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Ingrandisci</span>
                </button>
              )}
            </div>

            {!photoLoadError ? (
              <button
                type="button"
                onClick={() => setShowZoomPhoto(true)}
                className="w-full rounded-2xl overflow-hidden border border-white/10 bg-black/50 block cursor-pointer"
              >
                <img
                  src="/assets/aistudio/IMG_2041_869bd536.jpeg"
                  alt="Schema Terapia Settimanale"
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoLoadError(true)}
                  className="w-full h-auto object-contain"
                />
              </button>
            ) : (
              <div className="p-4 rounded-2xl bg-black/40 border border-white/10 text-center text-xs text-gray-400">
                Schema testuale completo disponibile sopra.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Zoom Modal for Therapy Photo */}
      {showZoomPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4"
          onClick={() => setShowZoomPhoto(false)}
        >
          <div className="w-full max-w-md flex justify-end mb-2">
            <button
              type="button"
              onClick={() => setShowZoomPhoto(false)}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 text-white flex items-center justify-center cursor-pointer"
              aria-label="Chiudi foto"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src="/assets/aistudio/IMG_2041_869bd536.jpeg"
            alt="Schema Terapia Settimanale Ingrandito"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[82vh] object-contain rounded-2xl border border-white/15"
          />
        </div>
      )}
    </div>
  );
};

interface MedDoseRowProps {
  step: string;
  title: string;
  dosage: string;
  badgeText?: string;
  checked: boolean;
  onToggle: () => void;
  accent: 'amber' | 'orange' | 'indigo';
}

const MedDoseRow: React.FC<MedDoseRowProps> = ({
  step,
  title,
  dosage,
  badgeText,
  checked,
  onToggle,
  accent
}) => {
  const accentRing =
    accent === 'amber'
      ? 'border-amber-400/50 bg-amber-500/12'
      : accent === 'orange'
      ? 'border-orange-400/50 bg-orange-500/12'
      : 'border-indigo-400/50 bg-indigo-500/12';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      className={`min-h-[60px] p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none active:scale-[0.99] ${
        checked ? accentRing : 'bg-[#15181E] border-white/10 hover:border-white/25'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-all shrink-0 ${
            checked
              ? 'bg-emerald-500 border-emerald-300 text-white shadow-[0_0_12px_rgba(16,185,129,0.45)]'
              : 'border-white/25 bg-black/40'
          }`}
        >
          {checked && <Check className="w-4 h-4 stroke-[3]" />}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-extrabold text-gray-400 tabular-nums">{step}</span>
            <span className={`text-sm font-extrabold ${checked ? 'text-emerald-200' : 'text-white'}`}>
              {title}
            </span>
            {badgeText && (
              <span className="text-[10px] font-bold text-amber-300 tabular-nums">
                · {badgeText}
              </span>
            )}
          </div>
          <span className="text-xs text-gray-300 block mt-0.5">{dosage}</span>
        </div>
      </div>
    </div>
  );
};

interface MontelukastRowProps {
  currentSlot: 'pomeriggio' | 'sera' | '';
  rowSlot: 'pomeriggio' | 'sera';
  onToggle: () => void;
}

const MontelukastRow: React.FC<MontelukastRowProps> = ({ currentSlot, rowSlot, onToggle }) => {
  const isCheckedHere = currentSlot === rowSlot;
  const isTakenOtherSlot = Boolean(currentSlot) && currentSlot !== rowSlot;

  if (isTakenOtherSlot) {
    return (
      <div className="min-h-[58px] p-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-950/15 flex items-center justify-between gap-3 opacity-80">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-7 h-7 rounded-lg border border-emerald-500/40 bg-emerald-500/20 flex items-center justify-center shrink-0">
            <Check className="w-4 h-4 text-emerald-300 stroke-[2.5]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-extrabold text-gray-400">4°</span>
              <span className="text-sm font-bold text-emerald-200">MONTELUKAST</span>
            </div>
            <span className="text-[11px] text-emerald-300/90 block mt-0.5">
              {currentSlot === 'pomeriggio'
                ? 'Già preso nel pomeriggio · non riprendere la sera'
                : 'Segnato per la sera · dose unica giornaliera'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggle}
          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-gray-300 shrink-0 cursor-pointer"
        >
          Sposta qui
        </button>
      </div>
    );
  }

  return (
    <MedDoseRow
      step="4°"
      title="MONTELUKAST"
      dosage={
        isCheckedHere
          ? `Preso ${rowSlot === 'pomeriggio' ? 'nel pomeriggio' : 'la sera'} (fino al 01/07/2027)`
          : '1 compressa · Pomeriggio o Sera (fino al 01/07/2027)'
      }
      checked={isCheckedHere}
      onToggle={onToggle}
      accent={rowSlot === 'pomeriggio' ? 'orange' : 'indigo'}
    />
  );
};

interface SchemaStepRowProps {
  order: string;
  name: string;
  lines: string[];
}

const SchemaStepRow: React.FC<SchemaStepRowProps> = ({ order, name, lines }) => (
  <div className="p-2.5 rounded-xl bg-black/30 border border-white/5 flex items-start gap-2.5">
    <span className="w-5 h-5 rounded-md bg-white/10 text-white font-extrabold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
      {order}
    </span>
    <div className="min-w-0">
      <div className="font-extrabold text-white">{name}</div>
      {lines.map((line, i) => (
        <div key={i} className="text-[11px] text-gray-300 leading-relaxed">
          {line}
        </div>
      ))}
    </div>
  </div>
);
