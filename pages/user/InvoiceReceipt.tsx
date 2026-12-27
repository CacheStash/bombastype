/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Printer, ArrowLeft, ShieldCheck, Pencil, Check } from 'lucide-react';

const formatCurrency = (amount: number): string => {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
};

const InvoiceReceipt: React.FC = () => {
  const { orderId } = useParams();
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [accessState, setAccessState] = useState<'ok' | 'unauthenticated' | 'denied'>('ok');
  const [isEditingBilling, setIsEditingBilling] = useState(false);

  const [buyerEmail, setBuyerEmail] = useState('');
  const [billingName, setBillingName] = useState('');
  const [billingCompany, setBillingCompany] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [billingTaxId, setBillingTaxId] = useState('');

  useEffect(() => {
    document.body.classList.add('allow-invoice-print');
    return () => {
      document.body.classList.remove('allow-invoice-print');
    };
  }, []);

  useEffect(() => {
    const fetchInvoice = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setAccessState('unauthenticated');
        setLoading(false);
        return;
      }
      if (user.email) setBuyerEmail(user.email);

      const { data: adminData } = await supabase
        .from('fontadmin')
        .select('id')
        .eq('id', user.id)
        .maybeSingle();
      const userIsAdmin = !!adminData;
      setIsAdmin(userIsAdmin);

      let query = supabase
        .from('font_history')
        .select(`
          *,
          fonts(name),
          fontbuyer(full_name, address, email)
        `)
        .eq('transaction_id', orderId);

      if (!userIsAdmin) {
        query = query.eq('user_id', user.id);
      }

      const { data: rows, error } = await query;

      if (!error && rows && rows.length > 0) {
        const isAuthorized = userIsAdmin || rows.every((r: any) => r.user_id === user.id);
        if (!isAuthorized) {
          setAccessState('denied');
          setLoading(false);
          return;
        }
        setData(rows);
        const buyer = rows[0].fontbuyer;
        if (buyer) {
          setBillingName(buyer.full_name || '');
          setBillingAddress(buyer.address || '');
          if (buyer.email) setBuyerEmail(buyer.email);
        }
      } else {
        setAccessState('denied');
      }
      setLoading(false);
    };

    fetchInvoice();
  }, [orderId]);

  if (loading) {
    return (
      <div className="p-20 text-center italic opacity-50 font-serif">
        Loading invoice...
      </div>
    );
  }

  if (accessState === 'unauthenticated') {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-6 py-20 text-center space-y-4">
        <h1 className="text-3xl font-display text-vintage-ink">Sign In Required</h1>
        <p className="text-sm text-vintage-ink/70 max-w-md font-sans">
          Please sign in with the account that purchased this order to view or download the invoice.
        </p>
        <Link
          to="/user/auth"
          className="vintage-btn btn-reverse inline-flex items-center gap-2 px-6 py-2.5 text-xs uppercase tracking-wider"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (accessState === 'denied' || data.length === 0) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-6 py-20 text-center space-y-4">
        <h1 className="text-3xl font-display text-vintage-ink">Access Denied</h1>
        <p className="text-sm text-vintage-ink/70 max-w-md font-sans">
          You do not have permission to view this invoice, or order <span className="font-mono font-bold">{orderId}</span> was not found in your account.
        </p>
        <Link
          to={isAdmin ? '/backstage' : '/user/dashboard'}
          className="vintage-btn btn-reverse inline-flex items-center gap-2 px-6 py-2.5 text-xs uppercase tracking-wider"
        >
          <ArrowLeft size={14} /> {isAdmin ? 'Back to Admin' : 'Back to Dashboard'}
        </Link>
      </div>
    );
  }

  const firstRow = data[0];
  const isTrialOrder = data.every((item) => item.download_type === 'trial');
  const issueDate = firstRow?.download_date
    ? new Date(firstRow.download_date).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'N/A';

  const invoiceNumber = `INV-${orderId || 'ORDER'}`;
  const paypalOrderId = firstRow?.metadata?.paypal_order_id || firstRow?.metadata?.paypal_capture_id || '';
  const couponCode = firstRow?.metadata?.coupon_code || '';
  const milestoneDiscount = firstRow?.metadata?.creator_milestone_discount || '';

  const lineItems = data.map((item) => {
    const isTrial = item.download_type === 'trial';
    const rawPrice = Number(item.metadata?.price_at_purchase ?? 0);
    const unitPrice = Number.isFinite(rawPrice) ? rawPrice : 0;
    const scopeLabel = isTrial
      ? 'Personal Use / Demo'
      : item.metadata?.is_single_style && item.metadata?.selected_style_label
        ? `Single Style (${item.metadata.selected_style_label})`
        : 'Full Family';
    const deviceLabel = isTrial
      ? null
      : item.tier === 'CORPORATE' || item.metadata?.is_corporate
        ? 'Unlimited Devices'
        : item.metadata?.device_label || '1 Device (Included)';
    const usages = isTrial
      ? ['DEMO']
      : (Array.isArray(item.usages) && item.usages.length > 0 ? item.usages : ['desktop']).map((u: string) =>
          u.replace(/_/g, ' & ').toUpperCase()
        );

    return {
      id: item.id,
      fontName: item.fonts?.name || 'Font License',
      isTrial,
      scopeLabel,
      deviceLabel,
      usages,
      tier: isTrial ? 'DEMO' : String(item.tier || 'SOLO').toUpperCase(),
      qty: 1,
      unitPrice,
    };
  });

  const subtotal = lineItems.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  const totalPaid = subtotal;

  const paymentMethod = isTrialOrder
    ? 'Complimentary / Demo'
    : paypalOrderId
      ? 'PayPal'
      : 'Online Payment';

  const handlePrintPdf = () => {
    const prevTitle = document.title;
    document.title = `Bombastype_${invoiceNumber}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  return (
    <div className="min-h-screen bg-vintage-background py-10 px-4 font-serif text-vintage-ink selection:bg-vintage-ink selection:text-vintage-paper">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              nav, footer:not(.invoice-footer), header:not(.invoice-header), .print-hidden, .ornate-border::before, .ornate-border::after { display: none !important; }
              body { display: block !important; background: #ffffff !important; margin: 0 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
              .ornate-border { border: none !important; box-shadow: none !important; background: #ffffff !important; padding: 0 !important; }
              .min-h-screen { min-height: 0 !important; padding: 0 !important; background: #ffffff !important; }
              .invoice-sheet {
                border: none !important;
                box-shadow: none !important;
                margin: 0 auto !important;
                padding: 20px 24px !important;
                background: #ffffff !important;
                max-width: 100% !important;
              }
            }
          `,
        }}
      />

      {/* TOOLBAR */}
      <div className="max-w-3xl mx-auto mb-6 flex flex-wrap justify-between items-center gap-3 print-hidden">
        <Link
          to={isAdmin ? '/backstage' : '/user/dashboard'}
          className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-vintage-accent hover:text-vintage-ink transition-colors font-sans"
        >
          <ArrowLeft size={14} /> {isAdmin ? 'Back to Admin' : 'Back to Dashboard'}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsEditingBilling((v) => !v)}
            className="vintage-btn px-4 py-2 text-[10px] font-bold uppercase tracking-wider flex items-center gap-2 font-sans cursor-pointer"
          >
            {isEditingBilling ? <Check size={13} /> : <Pencil size={13} />}
            {isEditingBilling ? 'Done Editing' : 'Edit Billing Details'}
          </button>

          <Link
            to={`/user/receipt/${orderId}`}
            className="vintage-btn px-4 py-2 text-[10px] font-bold uppercase tracking-wider flex items-center gap-2 font-sans"
          >
            <ShieldCheck size={13} /> License Certificate
          </Link>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="vintage-btn btn-reverse px-5 py-2 text-[10px] font-bold uppercase tracking-wider flex items-center gap-2 font-sans cursor-pointer"
          >
            <Printer size={13} /> Download Invoice PDF
          </button>
        </div>
      </div>

      {/* OPTIONAL BILLING EDITOR (CLIENT-SIDE ONLY, FOR ADDING COMPANY / SIRET / VAT BEFORE PDF PRINT) */}
      {isEditingBilling && (
        <div className="max-w-3xl mx-auto mb-6 p-5 bg-white border border-vintage-ink/20 print-hidden space-y-4 font-sans">
          <div className="flex items-center justify-between border-b border-vintage-ink/15 pb-2">
            <h2 className="text-xs font-bold uppercase tracking-widest text-vintage-ink">
              Customize Billing Details for PDF
            </h2>
            <span className="text-[10px] text-vintage-ink/60">
              Updates this invoice preview only before saving PDF
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-vintage-accent block">
                Full Name
              </span>
              <input
                type="text"
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                placeholder="Customer Name"
                className="w-full border border-vintage-ink/20 px-3 py-2 bg-vintage-paper/40 outline-none focus:border-vintage-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-vintage-accent block">
                Company / Studio (Optional)
              </span>
              <input
                type="text"
                value={billingCompany}
                onChange={(e) => setBillingCompany(e.target.value)}
                placeholder="Company or Studio Name"
                className="w-full border border-vintage-ink/20 px-3 py-2 bg-vintage-paper/40 outline-none focus:border-vintage-ink"
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-vintage-accent block">
                Billing Address
              </span>
              <textarea
                rows={2}
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                placeholder="Street address, City, Postal Code, Country"
                className="w-full border border-vintage-ink/20 px-3 py-2 bg-vintage-paper/40 outline-none focus:border-vintage-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-vintage-accent block">
                VAT / SIRET / Tax ID (Optional)
              </span>
              <input
                type="text"
                value={billingTaxId}
                onChange={(e) => setBillingTaxId(e.target.value)}
                placeholder="e.g. FRXX 123456789 / SIRET"
                className="w-full border border-vintage-ink/20 px-3 py-2 bg-vintage-paper/40 outline-none focus:border-vintage-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-vintage-accent block">
                Billing Email
              </span>
              <input
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                className="w-full border border-vintage-ink/20 px-3 py-2 bg-vintage-paper/40 outline-none focus:border-vintage-ink"
              />
            </label>
          </div>
        </div>
      )}

      {/* INVOICE SHEET */}
      <article className="invoice-sheet max-w-3xl mx-auto bg-white border border-vintage-ink/20 p-8 md:p-14 shadow-lg">
        {/* HEADER */}
        <header className="invoice-header flex flex-col sm:flex-row justify-between items-start gap-6 border-b border-vintage-ink/20 pb-8 mb-8">
          <div className="space-y-3">
            <img
              src="/LogoBombastype.png"
              alt="Bombastype"
              className="h-9 md:h-10 w-auto object-contain"
            />
            <div className="text-xs font-sans text-vintage-ink/70 leading-relaxed">
              <p className="font-semibold text-vintage-ink">Bombastype Type Foundry</p>
              <p>https://bombastype.com</p>
              <p>bombastype@gmail.com</p>
            </div>
          </div>

          <div className="sm:text-right space-y-2">
            <p className="text-[10px] font-sans font-bold uppercase tracking-[0.3em] text-vintage-accent">
              Official Billing Document
            </p>
            <h1 className="text-4xl font-display uppercase tracking-wide leading-none text-vintage-ink">
              Invoice
            </h1>
            <div className="pt-1 flex sm:justify-end">
              <span
                className={`inline-block px-3 py-0.5 text-[10px] font-sans font-bold uppercase tracking-widest border ${
                  isTrialOrder
                    ? 'border-vintage-accent text-vintage-accent bg-vintage-accent/10'
                    : 'border-vintage-ink bg-vintage-ink text-vintage-paper'
                }`}
              >
                {isTrialOrder ? 'Free / Demo' : 'Paid'}
              </span>
            </div>
          </div>
        </header>

        {/* BILL TO & INVOICE META */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10 font-sans text-xs">
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-vintage-accent">
              Billed To
            </p>
            <div className="space-y-1 text-vintage-ink">
              {billingCompany && (
                <p className="font-bold text-sm text-vintage-ink">{billingCompany}</p>
              )}
              <p className={billingCompany ? 'text-vintage-ink/85' : 'font-bold text-sm text-vintage-ink'}>
                {billingName || 'Valued Customer'}
              </p>
              {buyerEmail && <p className="text-vintage-ink/75">{buyerEmail}</p>}
              {billingAddress && (
                <p className="text-vintage-ink/75 whitespace-pre-line leading-relaxed pt-0.5">
                  {billingAddress}
                </p>
              )}
              {billingTaxId && (
                <p className="font-mono text-[11px] text-vintage-ink pt-1">
                  Tax / VAT / SIRET: {billingTaxId}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 md:pl-8">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-vintage-accent">
              Invoice Details
            </p>
            <div className="space-y-1.5 border border-vintage-ink/15 p-4 bg-vintage-paper/30">
              <div className="flex justify-between gap-4">
                <span className="text-vintage-ink/60 uppercase text-[10px] tracking-wider">Invoice No.</span>
                <span className="font-mono font-bold text-vintage-ink">{invoiceNumber}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-vintage-ink/60 uppercase text-[10px] tracking-wider">Order ID</span>
                <span className="font-mono text-vintage-ink">{orderId}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-vintage-ink/60 uppercase text-[10px] tracking-wider">Issue Date</span>
                <span className="text-vintage-ink font-medium">{issueDate}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-vintage-ink/60 uppercase text-[10px] tracking-wider">Payment</span>
                <span className="text-vintage-ink font-medium">{paymentMethod}</span>
              </div>
              {paypalOrderId && (
                <div className="flex justify-between gap-4">
                  <span className="text-vintage-ink/60 uppercase text-[10px] tracking-wider">Payment Ref</span>
                  <span className="font-mono text-[10px] text-vintage-ink/80 truncate max-w-[160px]" title={paypalOrderId}>
                    {paypalOrderId}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* LINE ITEMS */}
        <section className="mb-8 overflow-x-auto">
          <table className="w-full text-left border-collapse font-sans">
            <thead>
              <tr className="border-y border-vintage-ink/20 text-[10px] font-bold uppercase tracking-widest text-vintage-ink/70 bg-vintage-paper/40">
                <th className="py-3 px-3">Item & License Description</th>
                <th className="py-3 px-3 text-center w-16">Qty</th>
                <th className="py-3 px-3 text-right w-28">Unit Price</th>
                <th className="py-3 px-3 text-right w-28">Amount</th>
              </tr>
            </thead>
            <tbody className="text-xs divide-y divide-vintage-ink/10">
              {lineItems.map((item) => (
                <tr key={item.id}>
                  <td className="py-4 px-3 align-top space-y-1">
                    <p className="font-display text-lg text-vintage-ink leading-tight">
                      {item.fontName}
                    </p>
                    <p className="text-[11px] text-vintage-ink/75">
                      {item.scopeLabel}
                      {item.deviceLabel ? ` · ${item.deviceLabel}` : ''}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.usages.map((u: string, idx: number) => (
                        <span
                          key={idx}
                          className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 border border-vintage-ink/15 bg-vintage-paper/50 text-vintage-ink/80"
                        >
                          {u}
                        </span>
                      ))}
                      {!item.isTrial && (
                        <span className="text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 border border-vintage-ink/15 text-vintage-accent">
                          Tier: {item.tier}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-4 px-3 text-center align-top font-mono text-vintage-ink">
                    {item.qty}
                  </td>
                  <td className="py-4 px-3 text-right align-top font-mono text-vintage-ink/80">
                    {formatCurrency(item.unitPrice)}
                  </td>
                  <td className="py-4 px-3 text-right align-top font-mono font-bold text-vintage-ink">
                    {formatCurrency(item.unitPrice * item.qty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* TOTALS */}
        <section className="flex justify-end mb-12 font-sans">
          <div className="w-full sm:w-72 space-y-2 text-xs">
            <div className="flex justify-between text-vintage-ink/75">
              <span>Subtotal</span>
              <span className="font-mono">{formatCurrency(subtotal)}</span>
            </div>
            {(couponCode || milestoneDiscount) && (
              <div className="flex justify-between text-vintage-accent">
                <span>Discount Applied</span>
                <span className="font-mono text-[11px] font-semibold">
                  {couponCode || `${milestoneDiscount} OFF`}
                </span>
              </div>
            )}
            <div className="flex justify-between text-vintage-ink/75">
              <span>Tax / VAT</span>
              <span className="font-mono">{formatCurrency(0)}</span>
            </div>
            <div className="flex justify-between items-baseline border-t border-vintage-ink/20 pt-3 mt-2">
              <span className="text-[11px] font-bold uppercase tracking-widest text-vintage-ink">
                {isTrialOrder ? 'Total Due' : 'Total Paid (USD)'}
              </span>
              <span className="font-mono text-xl font-bold text-vintage-ink">
                {formatCurrency(totalPaid)}
              </span>
            </div>
          </div>
        </section>

        {/* FOOTER NOTES */}
        <footer className="invoice-footer border-t border-vintage-ink/15 pt-6 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 text-[10px] font-sans text-vintage-ink/60 leading-relaxed">
          <div className="space-y-1 max-w-md">
            <p className="font-bold uppercase tracking-wider text-vintage-ink/80">Notes</p>
            <p>
              Digital font software delivery — no physical shipment. Thank you for your purchase!
              For billing inquiries, contact bombastype@gmail.com.
            </p>
            <p className="text-[9px] opacity-80">
              This invoice is generated electronically and is valid without a handwritten signature.
            </p>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="font-mono uppercase tracking-widest text-vintage-ink/70">
              bombastype.com
            </p>
          </div>
        </footer>
      </article>
    </div>
  );
};

export default InvoiceReceipt;
