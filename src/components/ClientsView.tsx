import React, { useState } from 'react';
import { Building2, Edit3, Plus, Trash2, X } from 'lucide-react';
import type { Client, CurrencyCode, TimeEntry } from '../types';
import { CLIENT_COLOR_PRESETS, formatDurationHM, formatMoney } from '../types';

interface ClientsViewProps {
  clients: Client[];
  entries: TimeEntry[];
  onCreateClient: (payload: {
    name: string;
    email: string;
    hourlyRate: number;
    currency: CurrencyCode;
    color: string;
  }) => Promise<void>;
  onUpdateClient: (
    id: string,
    payload: {
      name: string;
      email: string;
      hourlyRate: number;
      currency: CurrencyCode;
      color: string;
    }
  ) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  entries,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [hourlyRate, setHourlyRate] = useState('85');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [color, setColor] = useState('#10B981');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const openAdd = () => {
    setEditingClient(null);
    setName('');
    setEmail('');
    setHourlyRate('85');
    setCurrency('USD');
    setColor('#10B981');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (c: Client) => {
    setEditingClient(c);
    setName(c.name);
    setEmail(c.email || '');
    setHourlyRate(String(c.hourlyRate));
    setCurrency(c.currency);
    setColor(c.color);
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(hourlyRate);
    if (!name.trim()) {
      setError('Client name is required.');
      return;
    }
    if (!Number.isFinite(rate) || rate < 0) {
      setError('Please enter a valid hourly rate.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        email: email.trim(),
        hourlyRate: rate,
        currency,
        color,
      };
      if (editingClient) {
        await onUpdateClient(editingClient.id, payload);
      } else {
        await onCreateClient(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save client.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#0B132B] dark:text-white">
            Clients &amp; Billing Rates
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Configure custom hourly rates, currencies, and calendar colors per client.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Add Client</span>
        </button>
      </div>

      {clients.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold">No clients yet</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
            Add your first client with an hourly rate and currency to begin tracking billable money.
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
          >
            Add First Client
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {clients.map((client) => {
            const clientEntries = entries.filter((e) => e.clientId === client.id);
            const totalSec = clientEntries.reduce((s, e) => s + e.durationSeconds, 0);
            const unbilledSec = clientEntries
              .filter((e) => e.billable && e.status === 'logged')
              .reduce((s, e) => s + e.durationSeconds, 0);
            const totalMoney = (totalSec / 3600) * client.hourlyRate;
            const unbilledMoney = (unbilledSec / 3600) * client.hourlyRate;

            return (
              <div
                key={client.id}
                className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-3.5 h-10 rounded-full shrink-0"
                      style={{ backgroundColor: client.color }}
                    />
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#0B132B] dark:text-white truncate">
                        {client.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {client.email || 'No billing email set'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(client)}
                      aria-label={`Edit ${client.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-emerald-500 transition-colors"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Delete client "${client.name}"?`)) {
                          onDeleteClient(client.id);
                        }
                      }}
                      aria-label={`Delete ${client.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Rate</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-[#0B132B] dark:text-white">
                      {formatMoney(client.hourlyRate, client.currency)}/h
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Total</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatMoney(totalMoney, client.currency)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {formatDurationHM(totalSec)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Unbilled</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoney(unbilledMoney, client.currency)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Client Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B132B] dark:text-white">
                {editingClient ? 'Edit Client' : 'Add New Client'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Client / Company Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Apex FinTech"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Client Billing Email (Optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="billing@client.com"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Hourly Rate
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                  >
                    {CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  Calendar &amp; Badge Color
                </span>
                <div className="flex flex-wrap gap-2">
                  {CLIENT_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setColor(preset.value)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors ${
                        color === preset.value
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: preset.value }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 min-h-[46px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-[2] min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-colors disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingClient ? 'Save Changes' : 'Create Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
