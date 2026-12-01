import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Client, TimeEntry } from '../types';
import { formatDurationHM, formatMoney, getLocalDateStr } from '../types';

interface CalendarViewProps {
  clients: Client[];
  entries: TimeEntry[];
  onCreateEntry: (payload: {
    clientId: string;
    title: string;
    description: string;
    date: string;
    startTime: string;
    endTime: string;
    durationSeconds: number;
    billable: boolean;
  }) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onRewriteAI: (rawInput: string, clientName?: string) => Promise<string>;
}

const START_HOUR = 6; // 06:00
const END_HOUR = 22; // 22:00
const TOTAL_SLOTS = (END_HOUR - START_HOUR) * 2; // 30-min slots
const SLOT_HEIGHT = 24; // px per 30 min -> 48px per hour

function slotIndexToTime(slot: number): string {
  const clamped = Math.max(0, Math.min(TOTAL_SLOTS, slot));
  const totalMinutes = START_HOUR * 60 + clamped * 30;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return START_HOUR * 60;
  return h * 60 + m;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  clients,
  entries,
  onCreateEntry,
  onDeleteEntry,
  onRewriteAI,
}) => {
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => getMondayOfWeek(new Date()));
  const [mobileDayIdx, setMobileDayIdx] = useState<number>(() => {
    const d = new Date().getDay();
    return d === 0 ? 6 : d - 1;
  });
  const [mobileSpan, setMobileSpan] = useState<1 | 3 | 7>(1);

  // Drag-to-add state
  const [dragState, setDragState] = useState<{
    dayDate: string;
    startSlot: number;
    currentSlot: number;
  } | null>(null);

  const gridBodyRef = useRef<HTMLDivElement | null>(null);

  // Quick-add modal state triggered after dragging
  const [draftModal, setDraftModal] = useState<{
    date: string;
    startTime: string;
    endTime: string;
    durationSeconds: number;
  } | null>(null);

  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [description, setDescription] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Inspect existing entry modal
  const [activeEntry, setActiveEntry] = useState<TimeEntry | null>(null);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(weekAnchor);
      d.setDate(weekAnchor.getDate() + idx);
      return {
        date: getLocalDateStr(d),
        shortDay: d.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('en-US', { month: 'short' }),
        isToday: getLocalDateStr(d) === getLocalDateStr(new Date()),
      };
    });
  }, [weekAnchor]);

  const visibleDays = useMemo(() => {
    if (mobileSpan === 7) return weekDays;
    if (mobileSpan === 3) {
      const start = Math.max(0, Math.min(4, mobileDayIdx - 1));
      return weekDays.slice(start, start + 3);
    }
    return [weekDays[mobileDayIdx] || weekDays[0]];
  }, [weekDays, mobileDayIdx, mobileSpan]);

  const weekSummary = useMemo(() => {
    const dateSet = new Set(weekDays.map((d) => d.date));
    let totalSec = 0;
    let totalMoney = 0;
    for (const e of entries) {
      if (!dateSet.has(e.date)) continue;
      totalSec += e.durationSeconds;
      const client = clients.find((c) => c.id === e.clientId);
      if (e.billable && client) {
        totalMoney += (e.durationSeconds / 3600) * client.hourlyRate;
      }
    }
    return { totalSec, totalMoney };
  }, [weekDays, entries, clients]);

  const computeSlotFromClientY = (clientY: number, colEl: HTMLElement): number => {
    const rect = colEl.getBoundingClientRect();
    const relY = clientY - rect.top;
    const rawSlot = Math.floor(relY / SLOT_HEIGHT);
    return Math.max(0, Math.min(TOTAL_SLOTS - 1, rawSlot));
  };

  const handleColumnPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    dayDate: string
  ) => {
    if ((e.target as HTMLElement).closest('[data-entry-block="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const slot = computeSlotFromClientY(e.clientY, e.currentTarget);
    setDragState({ dayDate, startSlot: slot, currentSlot: slot });
  };

  const handleColumnPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const slot = computeSlotFromClientY(e.clientY, e.currentTarget);
    if (slot !== dragState.currentSlot) {
      setDragState((prev) => (prev ? { ...prev, currentSlot: slot } : null));
    }
  };

  const handleColumnPointerUp = () => {
    if (!dragState) return;
    const minSlot = Math.min(dragState.startSlot, dragState.currentSlot);
    const maxSlot = Math.max(dragState.startSlot, dragState.currentSlot) + 1;
    const startTime = slotIndexToTime(minSlot);
    const endTime = slotIndexToTime(maxSlot);
    const durationSeconds = (maxSlot - minSlot) * 30 * 60;

    setSelectedClientId((prev) => prev || clients[0]?.id || '');
    setDescription('');
    setModalError('');
    setDraftModal({
      date: dragState.dayDate,
      startTime,
      endTime,
      durationSeconds,
    });
    setDragState(null);
  };

  const handleAIRewrite = async () => {
    if (!description.trim()) {
      setModalError('Type a short note first (e.g., "payment API").');
      return;
    }
    setAiBusy(true);
    setModalError('');
    try {
      const client = clients.find((c) => c.id === selectedClientId);
      const rewritten = await onRewriteAI(description, client?.name);
      setDescription(rewritten);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'AI rewrite unavailable.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftModal) return;
    if (!selectedClientId) {
      setModalError('Please add or select a client first.');
      return;
    }
    if (!description.trim()) {
      setModalError('Please enter a short description of your work.');
      return;
    }
    setSaving(true);
    setModalError('');
    try {
      await onCreateEntry({
        clientId: selectedClientId,
        title: description.trim().slice(0, 50),
        description: description.trim(),
        date: draftModal.date,
        startTime: draftModal.startTime,
        endTime: draftModal.endTime,
        durationSeconds: draftModal.durationSeconds,
        billable: true,
      });
      setDraftModal(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  };

  const shiftWeek = (delta: number) => {
    const next = new Date(weekAnchor);
    next.setDate(weekAnchor.getDate() + delta * 7);
    setWeekAnchor(next);
  };

  const renderDayColumn = (day: (typeof weekDays)[number]) => {
    const dayEntries = entries.filter((e) => e.date === day.date);
    const isDraggingThisDay = dragState?.dayDate === day.date;
    const dragMin = isDraggingThisDay
      ? Math.min(dragState.startSlot, dragState.currentSlot)
      : 0;
    const dragMax = isDraggingThisDay
      ? Math.max(dragState.startSlot, dragState.currentSlot) + 1
      : 0;

    return (
      <div
        key={day.date}
        onPointerDown={(e) => handleColumnPointerDown(e, day.date)}
        onPointerMove={handleColumnPointerMove}
        onPointerUp={handleColumnPointerUp}
        onPointerCancel={() => setDragState(null)}
        style={{ height: TOTAL_SLOTS * SLOT_HEIGHT }}
        className={`relative border-l border-slate-200 dark:border-slate-800/80 select-none touch-none cursor-crosshair ${
          day.isToday ? 'bg-emerald-500/[0.03]' : ''
        }`}
      >
        {/* Hour grid lines */}
        {Array.from({ length: END_HOUR - START_HOUR }, (_, hIdx) => (
          <div
            key={hIdx}
            style={{ top: hIdx * SLOT_HEIGHT * 2, height: SLOT_HEIGHT * 2 }}
            className="absolute inset-x-0 border-b border-slate-100 dark:border-slate-800/60 pointer-events-none"
          >
            <div
              style={{ top: SLOT_HEIGHT }}
              className="absolute inset-x-0 border-b border-dashed border-slate-100/70 dark:border-slate-800/30"
            />
          </div>
        ))}

        {/* Live Drag Selection Preview */}
        {isDraggingThisDay && (
          <div
            style={{
              top: dragMin * SLOT_HEIGHT,
              height: (dragMax - dragMin) * SLOT_HEIGHT,
            }}
            className="absolute inset-x-1 z-20 rounded-lg bg-emerald-500/25 border-2 border-emerald-500 px-2 py-1 pointer-events-none flex flex-col justify-between"
          >
            <div className="text-[11px] font-bold font-mono text-emerald-700 dark:text-emerald-200">
              {slotIndexToTime(dragMin)} – {slotIndexToTime(dragMax)}
            </div>
            <div className="text-[10px] font-mono font-semibold text-emerald-800 dark:text-emerald-300">
              {((dragMax - dragMin) * 0.5).toFixed(1)}h ·{' '}
              {formatMoney(
                (dragMax - dragMin) *
                  0.5 *
                  (clients.find((c) => c.id === (selectedClientId || clients[0]?.id))
                    ?.hourlyRate || 0),
                clients.find((c) => c.id === (selectedClientId || clients[0]?.id))
                  ?.currency || 'USD'
              )}
            </div>
          </div>
        )}

        {/* Logged Time Entry Blocks */}
        {dayEntries.map((entry) => {
          const client = clients.find((c) => c.id === entry.clientId);
          const startMin = timeToMinutes(entry.startTime || '09:00');
          const durationMin = Math.max(30, Math.round(entry.durationSeconds / 60));
          const offsetMin = Math.max(0, startMin - START_HOUR * 60);
          const topPx = (offsetMin / 30) * SLOT_HEIGHT;
          const heightPx = Math.max(26, (durationMin / 30) * SLOT_HEIGHT);
          const color = client?.color || '#10B981';
          const earned = entry.billable
            ? (entry.durationSeconds / 3600) * (client?.hourlyRate || 0)
            : 0;

          return (
            <button
              key={entry.id}
              type="button"
              data-entry-block="true"
              onClick={(ev) => {
                ev.stopPropagation();
                setActiveEntry(entry);
              }}
              style={{
                top: Math.min(topPx, TOTAL_SLOTS * SLOT_HEIGHT - 28),
                height: Math.min(heightPx, TOTAL_SLOTS * SLOT_HEIGHT - topPx),
                backgroundColor: `${color}22`,
                borderColor: color,
              }}
              className="absolute inset-x-1 z-10 rounded-lg border px-2 py-1 text-left overflow-hidden hover:brightness-110 transition-all shadow-xs"
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="text-[11px] font-bold truncate"
                  style={{ color }}
                >
                  {client?.name || 'Client'}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-900 dark:text-white shrink-0">
                  {formatMoney(earned, client?.currency)}
                </span>
              </div>
              {heightPx >= 42 && (
                <div className="text-[11px] text-slate-700 dark:text-slate-200 truncate mt-0.5">
                  {entry.description || entry.title}
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const draftClient = clients.find((c) => c.id === selectedClientId) || clients[0];
  const draftEarned =
    draftModal && draftClient
      ? (draftModal.durationSeconds / 3600) * draftClient.hourlyRate
      : 0;

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0B132B] dark:text-white">
            Weekly Calendar
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click or drag across any time slot to log billable hours · Week Total:{' '}
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {formatDurationHM(weekSummary.totalSec)} = {formatMoney(weekSummary.totalMoney)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mobile Day/3-Day/Week Selector */}
          <div className="flex lg:hidden items-center p-1 rounded-xl bg-slate-100 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800">
            {([1, 3, 7] as const).map((span) => (
              <button
                key={span}
                type="button"
                onClick={() => setMobileSpan(span)}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                  mobileSpan === span
                    ? 'bg-white dark:bg-[#14224A] text-[#0B132B] dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {span === 1 ? 'Day' : span === 3 ? '3-Day' : 'Week'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              aria-label="Previous week"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:border-emerald-500/50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekAnchor(getMondayOfWeek(new Date()));
                const d = new Date().getDay();
                setMobileDayIdx(d === 0 ? 6 : d - 1);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold hover:border-emerald-500/50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftWeek(1)}
              aria-label="Next week"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:border-emerald-500/50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Day Strip Selector when in Day/3-Day mode */}
      {mobileSpan !== 7 && (
        <div className="grid grid-cols-7 gap-1 lg:hidden">
          {weekDays.map((d, idx) => (
            <button
              key={d.date}
              type="button"
              onClick={() => setMobileDayIdx(idx)}
              className={`min-h-[48px] py-1.5 rounded-xl border text-center transition-colors ${
                mobileDayIdx === idx
                  ? 'bg-emerald-600 border-emerald-500 text-white'
                  : d.isToday
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400/50 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-[#0B132B] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <div className="text-[10px] font-medium opacity-80">{d.shortDay}</div>
              <div className="text-xs font-bold font-mono">{d.dayNum}</div>
            </button>
          ))}
        </div>
      )}

      {/* Calendar Grid (Full 7-day on lg+, responsive visibleDays on mobile) */}
      <div className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Desktop 7-Day Header */}
        <div className="hidden lg:grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1F]">
          <div className="py-2.5 text-[11px] font-mono text-slate-400 text-center flex items-center justify-center">
            <Clock className="w-3.5 h-3.5" />
          </div>
          {weekDays.map((d) => (
            <div
              key={d.date}
              className={`py-2.5 px-2 text-center border-l border-slate-200 dark:border-slate-800 ${
                d.isToday ? 'bg-emerald-500/10' : ''
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {d.shortDay}
              </div>
              <div
                className={`text-sm font-extrabold font-mono mt-0.5 ${
                  d.isToday
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[#0B132B] dark:text-white'
                }`}
              >
                {d.monthShort} {d.dayNum}
              </div>
            </div>
          ))}
        </div>

        {/* Mobile Header */}
        <div
          className="grid lg:hidden border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1F]"
          style={{
            gridTemplateColumns: `48px repeat(${visibleDays.length}, minmax(0, 1fr))`,
          }}
        >
          <div className="py-2 text-[10px] font-mono text-slate-400 flex items-center justify-center">
            <Clock className="w-3.5 h-3.5" />
          </div>
          {visibleDays.map((d) => (
            <div
              key={d.date}
              className={`py-2 px-1 text-center border-l border-slate-200 dark:border-slate-800 ${
                d.isToday ? 'bg-emerald-500/10' : ''
              }`}
            >
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                {d.shortDay}
              </div>
              <div className="text-xs font-extrabold font-mono text-[#0B132B] dark:text-white">
                {d.dayNum}
              </div>
            </div>
          ))}
        </div>

        {/* Scrollable Time Grid Body */}
        <div ref={gridBodyRef} className="max-h-[540px] overflow-y-auto">
          {/* Desktop 7 columns */}
          <div className="hidden lg:grid grid-cols-[56px_repeat(7,minmax(0,1fr))]">
            <div className="relative" style={{ height: TOTAL_SLOTS * SLOT_HEIGHT }}>
              {Array.from({ length: END_HOUR - START_HOUR }, (_, hIdx) => (
                <div
                  key={hIdx}
                  style={{ top: hIdx * SLOT_HEIGHT * 2 }}
                  className="absolute inset-x-0 pr-2 -mt-2 text-right text-[11px] font-mono text-slate-400"
                >
                  {String(START_HOUR + hIdx).padStart(2, '0')}:00
                </div>
              ))}
            </div>
            {weekDays.map((day) => renderDayColumn(day))}
          </div>

          {/* Mobile responsive columns */}
          <div
            className="grid lg:hidden"
            style={{
              gridTemplateColumns: `48px repeat(${visibleDays.length}, minmax(0, 1fr))`,
            }}
          >
            <div className="relative" style={{ height: TOTAL_SLOTS * SLOT_HEIGHT }}>
              {Array.from({ length: END_HOUR - START_HOUR }, (_, hIdx) => (
                <div
                  key={hIdx}
                  style={{ top: hIdx * SLOT_HEIGHT * 2 }}
                  className="absolute inset-x-0 pr-1.5 -mt-2 text-right text-[10px] font-mono text-slate-400"
                >
                  {String(START_HOUR + hIdx).padStart(2, '0')}:00
                </div>
              ))}
            </div>
            {visibleDays.map((day) => renderDayColumn(day))}
          </div>
        </div>
      </div>

      {/* Drag-to-Add Quick Confirm Modal */}
      {draftModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B132B] dark:text-white">
                  Log Dragged Hours
                </h3>
                <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {draftModal.date} · {draftModal.startTime} – {draftModal.endTime} (
                  {formatDurationHM(draftModal.durationSeconds)} ={' '}
                  {formatMoney(draftEarned, draftClient?.currency)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftModal(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDraft} className="p-5 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Client
                </label>
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({formatMoney(c.hourlyRate, c.currency)}/hr)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Work Description
                  </label>
                  <button
                    type="button"
                    onClick={handleAIRewrite}
                    disabled={aiBusy}
                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiBusy ? 'Rewriting...' : 'AI Rewrite'}</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder='Type e.g. "payment API" then tap AI Rewrite'
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDraftModal(null)}
                  className="flex-1 min-h-[46px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-[2] min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Hours'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect / Delete Existing Entry Modal */}
      {activeEntry && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {activeEntry.date} · {activeEntry.startTime} – {activeEntry.endTime}
                </div>
                <h3 className="text-base font-bold text-[#0B132B] dark:text-white mt-0.5">
                  {clients.find((c) => c.id === activeEntry.clientId)?.name || 'Client'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveEntry(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-200">
              {activeEntry.description || activeEntry.title}
            </p>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {formatDurationHM(activeEntry.durationSeconds)} ·{' '}
                {formatMoney(
                  (activeEntry.durationSeconds / 3600) *
                    (clients.find((c) => c.id === activeEntry.clientId)?.hourlyRate || 0),
                  clients.find((c) => c.id === activeEntry.clientId)?.currency
                )}
              </div>

              <button
                type="button"
                onClick={async () => {
                  await onDeleteEntry(activeEntry.id);
                  setActiveEntry(null);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
