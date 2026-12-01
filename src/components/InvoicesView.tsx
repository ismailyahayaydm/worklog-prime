import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Mail,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import type { Client, Invoice, TimeEntry } from '../types';
import { formatDurationHM, formatMoney } from '../types';
import { downloadInvoicePDF } from '../utils/exports';

interface InvoicesViewProps {
  clients: Client[];
  entries: TimeEntry[];
  invoices: Invoice[];
  freelancerName: string;
  onCreateInvoice: (payload: {
    clientId: string;
    entryIds: string[];
    taxRate: number;
    notes: string;
  }) => Promise<Invoice>;
  onUpdateInvoiceStatus: (id: string, status: Invoice['status']) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
  onOpenApprovalPreview: (token: string) => void;
  onToast: (msg: string) => void;
}

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  clients,
  entries,
  invoices,
  freelancerName,
  onCreateInvoice,
  onUpdateInvoiceStatus,
  onDeleteInvoice,
  onOpenApprovalPreview,
  onToast,
}) => {
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [taxRate, setTaxRate] = useState('0');
  const [notes, setNotes] = useState('Net 14 payment terms. Thank you for your business!');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Clients with unbilled billable hours ready for 1-click invoicing
  const unbilledByClient = useMemo(() => {
    return clients
      .map((client) => {
        const unbilledEntries = entries.filter(
          (e) => e.clientId === client.id && e.billable && e.status === 'logged'
        );
        const seconds = unbilledEntries.reduce((s, e) => s + e.durationSeconds, 0);
        const amount = (seconds / 3600) * client.hourlyRate;
        return { client, unbilledEntries, seconds, amount };
      })
      .filter((item) => item.unbilledEntries.length > 0);
  }, [clients, entries]);

  const handleQuickInvoice = async (clientId: string, entryIds: string[]) => {
    setCreating(true);
    try {
      const inv = await onCreateInvoice({
        clientId,
        entryIds,
        taxRate: Number(taxRate) || 0,
        notes,
      });
      onToast(`Invoice ${inv.invoiceNumber} created (${formatMoney(inv.total, inv.currency)})!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create invoice.');
    } finally {
      setCreating(false);
    }
  };

  const getApprovalUrl = (token: string) => {
    return `${window.location.origin}/?approve=${encodeURIComponent(token)}`;
  };

  const handleCopyApprovalLink = async (inv: Invoice) => {
    const url = getApprovalUrl(inv.approvalToken);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(inv.id);
      onToast('Public client approval link copied!');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onToast(url);
    }
  };

  const handleSendToClientEmail = (inv: Invoice) => {
    const approvalUrl = getApprovalUrl(inv.approvalToken);
    const subject = encodeURIComponent(
      `Invoice ${inv.invoiceNumber} (${formatMoney(inv.total, inv.currency)}) from ${freelancerName}`
    );
    const body = encodeURIComponent(
      `Hi ${inv.clientName},\n\nPlease find your invoice ${inv.invoiceNumber} for ${formatMoney(
        inv.total,
        inv.currency
      )}.\n\nYou can review the logged hours and click Approve (no login needed) here:\n${approvalUrl}\n\nThank you,\n${freelancerName}`
    );
    window.location.href = `mailto:${inv.clientEmail || ''}?subject=${subject}&body=${body}`;
  };

  return (
    <div className="space-y-6">
      {/* 1-Click Invoice Generator */}
      <section className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold text-[#0B132B] dark:text-white flex items-center gap-2">
              <Zap className="w-5 h-5 text-emerald-500" />
              <span>1-Click Invoice Generator</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Convert unbilled hours into an offline PDF invoice and share a no-login Client Approval link.
            </p>
          </div>
        </div>

        {unbilledByClient.length === 0 ? (
          <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
            All billable hours have been invoiced! Log new work hours to generate your next invoice.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {unbilledByClient.map(({ client, unbilledEntries, seconds, amount }) => (
              <div
                key={client.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: client.color }}
                      />
                      <span className="font-bold text-sm text-[#0B132B] dark:text-white">
                        {client.name}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-1">
                      {unbilledEntries.length} unbilled entries · {formatDurationHM(seconds)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoney(amount, client.currency)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      @{formatMoney(client.hourlyRate, client.currency)}/hr
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={creating}
                  onClick={() =>
                    handleQuickInvoice(
                      client.id,
                      unbilledEntries.map((e) => e.id)
                    )
                  }
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  <span>1-Click Create Invoice</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Optional Invoice Defaults */}
        {unbilledByClient.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Tax % (Optional)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Invoice Notes / Payment Terms
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
          </div>
        )}
      </section>

      {/* Invoices List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#0B132B] dark:text-white">
            Generated Invoices ({invoices.length})
          </h3>
        </div>

        {invoices.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-bold">No invoices yet</div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Use the 1-Click Invoice Generator above to bundle unbilled hours into a PDF invoice.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {invoices.map((inv) => {
              const statusColor =
                inv.status === 'approved' || inv.status === 'paid'
                  ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800'
                  : inv.status === 'changes_requested'
                  ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800'
                  : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700';

              const statusText =
                inv.status === 'approved'
                  ? 'Client Approved'
                  : inv.status === 'paid'
                  ? 'Paid'
                  : inv.status === 'changes_requested'
                  ? 'Changes Requested'
                  : 'Awaiting Approval';

              return (
                <div
                  key={inv.id}
                  className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-extrabold text-sm text-[#0B132B] dark:text-white">
                          {inv.invoiceNumber}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${statusColor}`}
                        >
                          {statusText}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-700 dark:text-slate-200 mt-1">
                        {inv.clientName}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        Issued {inv.issuedAt} · Due {inv.dueAt} · {inv.items.length} item(s)
                      </div>
                    </div>

                    <div className="text-left sm:text-right">
                      <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatMoney(inv.total, inv.currency)}
                      </div>
                      {inv.clientNote && (
                        <div className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                          Note: “{inv.clientNote}”
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => downloadInvoicePDF(inv, freelancerName)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0B132B] hover:bg-[#14224A] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-[#0B132B] text-xs font-bold flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyApprovalLink(inv)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition-colors"
                    >
                      {copiedId === inv.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === inv.id ? 'Link Copied' : 'Copy Approval Link'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenApprovalPreview(inv.approvalToken)}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center gap-1.5 hover:border-emerald-500/50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Preview Client View</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSendToClientEmail(inv)}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center gap-1.5 hover:border-emerald-500/50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Send Email</span>
                    </button>

                    {inv.status !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => onUpdateInvoiceStatus(inv.id, 'paid')}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 hover:border-emerald-500/50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Paid</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete invoice ${inv.invoiceNumber}? Its hours will return to unbilled.`
                          )
                        ) {
                          onDeleteInvoice(inv.id);
                        }
                      }}
                      aria-label={`Delete invoice ${inv.invoiceNumber}`}
                      className="min-h-[42px] min-w-[42px] ml-auto rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
