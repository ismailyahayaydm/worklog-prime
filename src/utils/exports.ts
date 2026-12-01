import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { Client, Invoice, TimeEntry } from '../types';
import { formatDurationHM, formatMoney } from '../types';

/**
 * Generates and downloads a branded PDF invoice 100% offline (no network/CDN calls).
 */
export function downloadInvoicePDF(invoice: Invoice, freelancerName = 'WorkLog Prime Freelancer') {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 44;
  let y = 0;

  // Deep Navy Header Banner
  doc.setFillColor(11, 19, 43); // #0B132B
  doc.rect(0, 0, pageW, 118, 'F');

  // Emerald accent strip along bottom of header
  doc.setFillColor(16, 185, 129); // #10B981
  doc.rect(0, 115, pageW, 3, 'F');

  // Brand Mark & Name
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('WorkLog Prime', margin, 52);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208); // Soft emerald tint
  doc.text('Every Hour Logged. Every Hour Billed.', margin, 70);

  doc.setTextColor(203, 213, 225);
  doc.text(`Issued by: ${freelancerName}`, margin, 92);

  // Invoice Meta (Top Right)
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('INVOICE', pageW - margin, 48, { align: 'right' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(52, 211, 153);
  doc.text(invoice.invoiceNumber, pageW - margin, 68, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Issued: ${invoice.issuedAt}  |  Due: ${invoice.dueAt}`, pageW - margin, 88, {
    align: 'right',
  });

  y = 152;

  // Bill To & Status Box
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILL TO', margin, y);
  doc.text('STATUS', pageW - margin, y, { align: 'right' });

  y += 16;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(invoice.clientName, margin, y);

  const statusLabel =
    invoice.status === 'approved'
      ? 'APPROVED'
      : invoice.status === 'paid'
      ? 'PAID'
      : invoice.status === 'changes_requested'
      ? 'CHANGES REQUESTED'
      : 'PENDING APPROVAL';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(
    invoice.status === 'approved' || invoice.status === 'paid' ? 5 : 15,
    invoice.status === 'approved' || invoice.status === 'paid' ? 150 : 23,
    invoice.status === 'approved' || invoice.status === 'paid' ? 105 : 42
  );
  doc.text(statusLabel, pageW - margin, y, { align: 'right' });

  if (invoice.clientEmail) {
    y += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(invoice.clientEmail, margin, y);
  }

  y += 30;

  // Table Header
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, pageW - margin * 2, 26, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);

  const colDate = margin + 10;
  const colDesc = margin + 88;
  const colHrs = pageW - margin - 145;
  const colRate = pageW - margin - 80;
  const colAmt = pageW - margin - 10;

  doc.text('DATE', colDate, y + 17);
  doc.text('WORK DESCRIPTION', colDesc, y + 17);
  doc.text('HOURS', colHrs, y + 17, { align: 'right' });
  doc.text('RATE', colRate, y + 17, { align: 'right' });
  doc.text('AMOUNT', colAmt, y + 17, { align: 'right' });

  y += 38;

  // Line Items
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  for (const item of invoice.items) {
    const descLines = doc.splitTextToSize(item.description, 225) as string[];
    const rowHeight = Math.max(22, descLines.length * 13 + 8);

    if (y + rowHeight > 740) {
      doc.addPage();
      y = 54;
    }

    doc.setTextColor(71, 85, 105);
    doc.setFont('courier', 'normal');
    doc.text(item.date, colDate, y);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.text(descLines, colDesc, y);

    doc.setFont('courier', 'normal');
    doc.text(item.hours.toFixed(2), colHrs, y, { align: 'right' });
    doc.text(formatMoney(item.rate, invoice.currency), colRate, y, { align: 'right' });
    doc.setFont('courier', 'bold');
    doc.text(formatMoney(item.amount, invoice.currency), colAmt, y, { align: 'right' });

    y += rowHeight - 4;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 14;
  }

  y += 10;

  // Totals Block
  const totalsX = pageW - margin - 190;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal', totalsX, y);
  doc.setFont('courier', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(formatMoney(invoice.subtotal, invoice.currency), colAmt, y, { align: 'right' });

  if (invoice.taxRate > 0) {
    y += 18;
    const taxAmt = invoice.total - invoice.subtotal;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Tax (${invoice.taxRate}%)`, totalsX, y);
    doc.setFont('courier', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(formatMoney(taxAmt, invoice.currency), colAmt, y, { align: 'right' });
  }

  y += 16;
  doc.setFillColor(11, 19, 43);
  doc.roundedRect(totalsX - 12, y, 202, 34, 6, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL DUE', totalsX, y + 21);

  doc.setFont('courier', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(52, 211, 153);
  doc.text(formatMoney(invoice.total, invoice.currency), colAmt, y + 21, { align: 'right' });

  // Notes
  if (invoice.notes) {
    y += 64;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('NOTES & PAYMENT TERMS', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const noteLines = doc.splitTextToSize(invoice.notes, pageW - margin * 2) as string[];
    doc.text(noteLines, margin, y);
  }

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Generated offline by WorkLog Prime — Every Hour Logged. Every Hour Billed.',
    pageW / 2,
    doc.internal.pageSize.getHeight() - 28,
    { align: 'center' }
  );

  doc.save(`${invoice.invoiceNumber}-${invoice.clientName.replace(/[^a-z0-9]/gi, '_')}.pdf`);
}

/**
 * Generates and downloads a Timesheet Report PDF 100% offline.
 */
export function exportTimesheetPDF(
  entries: TimeEntry[],
  clients: Client[],
  freelancerName = 'Freelancer'
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;

  // Header
  doc.setFillColor(11, 19, 43);
  doc.rect(0, 0, pageW, 88, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 85, pageW, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('WorkLog Prime — Timesheet Export', margin, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Prepared for: ${freelancerName}  |  Entries: ${entries.length}  |  Generated: ${new Date().toLocaleDateString()}`,
    margin,
    64
  );

  let y = 116;

  // Table Head
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, pageW - margin * 2, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);

  doc.text('DATE', margin + 8, y + 16);
  doc.text('CLIENT', margin + 78, y + 16);
  doc.text('DESCRIPTION', margin + 178, y + 16);
  doc.text('TIME', pageW - margin - 105, y + 16, { align: 'right' });
  doc.text('EARNED', pageW - margin - 8, y + 16, { align: 'right' });

  y += 36;

  let totalSeconds = 0;

  for (const e of entries) {
    const client = clients.find((c) => c.id === e.clientId);
    const rate = client?.hourlyRate || 0;
    const currency = client?.currency || 'USD';
    const earned = e.billable ? (e.durationSeconds / 3600) * rate : 0;
    totalSeconds += e.durationSeconds;

    const descText = e.description || e.title;
    const descLines = doc.splitTextToSize(descText, 195) as string[];
    const rowH = Math.max(20, descLines.length * 12 + 8);

    if (y + rowH > 760) {
      doc.addPage();
      y = 48;
    }

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(e.date, margin + 8, y);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text((client?.name || 'Client').slice(0, 18), margin + 78, y);

    doc.setFont('helvetica', 'normal');
    doc.text(descLines, margin + 178, y);

    doc.setFont('courier', 'normal');
    doc.text(formatDurationHM(e.durationSeconds), pageW - margin - 105, y, { align: 'right' });

    doc.setFont('courier', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(e.billable ? formatMoney(earned, currency) : 'Non-billable', pageW - margin - 8, y, {
      align: 'right',
    });

    y += rowH - 4;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 14;
  }

  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(11, 19, 43);
  doc.text(`Total Logged Time: ${formatDurationHM(totalSeconds)}`, margin, y);

  doc.save(`WorkLog-Prime-Timesheet-${new Date().toISOString().slice(0, 10)}.pdf`);
}

/**
 * Generates and downloads a Timesheet CSV 100% offline.
 */
export function exportTimesheetCSV(entries: TimeEntry[], clients: Client[]) {
  const headers = [
    'Date',
    'Client',
    'Title',
    'Description',
    'Start Time',
    'End Time',
    'Hours',
    'Hourly Rate',
    'Currency',
    'Earned Amount',
    'Status',
  ];

  const escapeCsv = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = entries.map((e) => {
    const client = clients.find((c) => c.id === e.clientId);
    const hours = Number((e.durationSeconds / 3600).toFixed(2));
    const rate = client?.hourlyRate || 0;
    const currency = client?.currency || 'USD';
    const earned = e.billable ? Number((hours * rate).toFixed(2)) : 0;

    return [
      e.date,
      client?.name || 'Unknown',
      e.title,
      e.description,
      e.startTime,
      e.endTime,
      hours,
      rate,
      currency,
      earned,
      e.status,
    ]
      .map(escapeCsv)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `WorkLog-Prime-Timesheet-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads a native Excel (.xlsx) workbook 100% offline using SheetJS.
 */
export function exportTimesheetExcel(entries: TimeEntry[], clients: Client[]) {
  const data = entries.map((e) => {
    const client = clients.find((c) => c.id === e.clientId);
    const hours = Number((e.durationSeconds / 3600).toFixed(2));
    const rate = client?.hourlyRate || 0;
    const currency = client?.currency || 'USD';
    const earned = e.billable ? Number((hours * rate).toFixed(2)) : 0;

    return {
      Date: e.date,
      Client: client?.name || 'Unknown',
      Title: e.title,
      Description: e.description,
      'Start Time': e.startTime,
      'End Time': e.endTime,
      Hours: hours,
      Rate: rate,
      Currency: currency,
      'Earned Amount': earned,
      Billable: e.billable ? 'Yes' : 'No',
      Status: e.status,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(data);
  worksheet['!cols'] = [
    { wch: 12 },
    { wch: 20 },
    { wch: 24 },
    { wch: 44 },
    { wch: 10 },
    { wch: 10 },
    { wch: 8 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 9 },
    { wch: 12 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Timesheet');
  XLSX.writeFile(
    workbook,
    `WorkLog-Prime-Timesheet-${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}
