import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCheck2,
  MessageSquare,
  Moon,
  Sun,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import type { Invoice } from '../types';
import { formatMoney } from '../types';
import { downloadInvoicePDF } from '../utils/exports';

interface PublicInvoiceData {
  invoiceNumber: string;
  freelancerName: string;
  clientName: string;
  currency: string;
  hourlyRate: number;
  items: {
    entryId: string;
    date: string;
    description: string;
    hours: number;
    rate: number;
    amount: number;
  }[];
  subtotal: number;
  taxRate: number;
  total: number;
  notes: string;
  status: 'sent' | 'approved' | 'changes_requested' | 'paid';
  clientNote: string;
  issuedAt: string;
  dueAt: string;
  approvedAt: string | null;
}

interface ClientApprovalPortalProps {
  token: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onExitPortal: () => void;
}

export const ClientApprovalPortal: React.FC<ClientApprovalPortalProps> = ({
  token,
  isDark,
  onToggleTheme,
  onExitPortal,
}) => {
  const [invoice, setInvoice] = useState<PublicInvoiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionMsg, setActionMsg] = useState('');

  const fetchInvoice = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/public/approval/${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Approval link not found.');
      setInvoice(data.invoice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load approval request.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoice();
  }, [token]);

  const handleApprove = async () => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/public/approval/${encodeURIComponent(token)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Approval failed.');
      setActionMsg('Timesheet and invoice approved! Thank you.');
      await fetchInvoice();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestChanges = async () => {
    if (!note.trim()) {
      setError('Please enter a brief note describing what needs updating.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(
        `/api/public/approval/${encodeURIComponent(token)}/request-changes`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit feedback.');
      setActionMsg('Change request sent back to the freelancer.');
      await fetchInvoice();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadOfflinePDF = () => {
    if (!invoice) return;
    const pdfInvoice: Invoice = {
      id: 'public',
      userId: 'public',
      clientId: 'public',
      invoiceNumber: invoice.invoiceNumber,
      clientName: invoice.clientName,
      clientEmail: '',
      currency: invoice.currency,
      hourlyRate: invoice.hourlyRate,
      items: invoice.items,
      subtotal: invoice.subtotal,
      taxRate: invoice.taxRate,
      total: invoice.total,
      notes: invoice.notes,
      status: invoice.status,
      approvalToken: token,
      issuedAt: invoice.issuedAt,
      dueAt: invoice.dueAt,
      approvedAt: invoice.approvedAt,
    };
    downloadInvoicePDF(pdfInvoice, invoice.freelancerName);
  };

  const totalHours = invoice
    ? invoice.items.reduce((acc, item) => acc + item.hours, 0)
    : 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070D1F] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B132B]/90 backdrop-blur-md px-4 sm:px-6 py-3.5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <BrandLogo size="sm" showTagline />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
            >
              {isDark ? <Sun className="w-4 h-4 text-emerald-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onExitPortal}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold hover:border-emerald-500/50 transition-colors"
            >
              Freelancer Sign In
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
            Loading client approval sheet...
          </div>
        ) : error && !invoice ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#0B132B] border border-rose-200 dark:border-rose-900/50 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <h1 className="text-lg font-bold">Approval Link Unavailable</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">{error}</p>
          </div>
        ) : invoice ? (
          <div className="space-y-5">
            {/* Header Summary */}
            <div className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Client Approval Portal · No Login Required
                  </div>
                  <h1 className="text-2xl font-extrabold text-[#0B132B] dark:text-white mt-1">
                    Invoice {invoice.invoiceNumber}
                  </h1>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    From <span className="font-semibold text-slate-800 dark:text-slate-200">{invoice.freelancerName}</span>{' '}
                    to <span className="font-semibold text-slate-800 dark:text-slate-200">{invoice.clientName}</span>
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Total Amount</div>
                  <div className="text-3xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatMoney(invoice.total, invoice.currency)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    {totalHours.toFixed(2)}h total · Issued {invoice.issuedAt}
                  </div>
                </div>
              </div>

              {/* Status Banner */}
              {invoice.status === 'approved' || invoice.status === 'paid' ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <span className="font-bold">Approved</span>
                    {invoice.approvedAt && (
                      <span className="text-xs ml-2 opacity-80">
                        on {new Date(invoice.approvedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              ) : invoice.status === 'changes_requested' ? (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-sm text-amber-800 dark:text-amber-200">
                  <span className="font-bold">Changes Requested:</span> {invoice.clientNote}
                </div>
              ) : null}

              {actionMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {actionMsg}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {/* Line Items Table */}
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-[#070D1F] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Work Description</th>
                      <th className="py-2.5 px-3 text-right">Hours</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {invoice.items.map((item) => (
                      <tr key={item.entryId}>
                        <td className="py-3 px-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {item.date}
                        </td>
                        <td className="py-3 px-3 text-slate-800 dark:text-slate-200">
                          {item.description}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                          {item.hours.toFixed(2)}h
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums font-semibold text-right whitespace-nowrap">
                          {formatMoney(item.amount, invoice.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {invoice.notes && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">Notes:</span> {invoice.notes}
                </p>
              )}

              {/* Client Approval Controls */}
              <div className="pt-2 space-y-3 border-t border-slate-200 dark:border-slate-800">
                {invoice.status !== 'approved' && invoice.status !== 'paid' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Optional Approval Note or Feedback
                      </label>
                      <div className="relative">
                        <MessageSquare className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                        <textarea
                          rows={2}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Add an approval comment or request a revision..."
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-emerald-500 resize-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleApprove}
                        className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                      >
                        <FileCheck2 className="w-4 h-4" />
                        <span>{submitting ? 'Submitting...' : 'Approve Hours & Invoice'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleRequestChanges}
                        className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm transition-colors"
                      >
                        Request Changes
                      </button>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={handleDownloadOfflinePDF}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500/60 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Download Offline PDF Copy</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
};
