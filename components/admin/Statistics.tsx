/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell 
} from 'recharts';
import { Download, ChevronLeft, ChevronRight, Filter, Calendar, Users, TrendingUp } from 'lucide-react';

// --- TYPES & INTERFACES ---
interface OrderData {
  id: string;
  transaction_id: string;
  download_type: 'trial' | 'full';
  download_date: string;
  font_name: string;
  buyer_email: string;
  usages: string[];
  metadata: {
    price_at_purchase?: number;
    traffic_source?: string;
    affiliate_ref?: string | null;
    is_sandbox?: boolean;
    paypal_mode?: string;
  };
}

interface SubscriberData {
  email: string;
  source: string;
  status: string;
  created_at: string;
}

interface ChartPoint {
  date?: string;
  name?: string;
  amount?: number;
  count?: number;
  revenue?: number;
  value?: number;
}

interface WarmLead {
  email: string;
  fonts: string;
  lastDate: string;
}

interface SourceStat {
  name: string;
  paid: number;
  trial: number;
  revenue: number;
  value: number;
}

interface StatsResult {
  lineData: ChartPoint[];
  barData: ChartPoint[];
  pieData: ChartPoint[];
  sourceData: SourceStat[];
  totalRevenue: number;
  paidCount: number;
  trialCount: number;
  aov: number;
  conversionRate: number;
  repeatBuyerRate: number;
  warmLeads: WarmLead[];
}

// Vintage Palette for Charts
const COLORS = ['#2c241a', '#8b6b4a', '#4a3c2c', '#c2b280', '#5c4d3c', '#a69076'];

const Statistics: React.FC = () => {
  const [salesData, setSalesData] = useState<OrderData[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberData[]>([]);
  const [loading, setLoading] = useState(true);
  const [subPage, setSubPage] = useState(1);
  const [subCount, setSubCount] = useState(0);
  const itemsPerPage = 10;

  // Filters State
  const [dateRange, setDateRange] = useState('monthly');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [fontFilter, setFontFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [excludeSandbox, setExcludeSandbox] = useState(true);
  const [excludedEmailsInput, setExcludedEmailsInput] = useState(() => {
    try { return localStorage.getItem('bt_stats_excluded_emails') || ''; } catch { return ''; }
  });

  const handleExcludedEmailsChange = (val: string) => {
    setExcludedEmailsInput(val);
    try { localStorage.setItem('bt_stats_excluded_emails', val); } catch (_) {}
  };

  const { filteredSalesData, excludedSandboxCount } = useMemo(() => {
    if (!excludeSandbox) return { filteredSalesData: salesData, excludedSandboxCount: 0 };
    const customExcluded = excludedEmailsInput
      .split(',')
      .map(e => e.trim().toLowerCase())
      .filter(Boolean);

    let hidden = 0;
    const kept = salesData.filter((row) => {
      const email = (row.buyer_email || '').trim().toLowerCase();
      const tx = (row.transaction_id || '').trim().toUpperCase();
      const isSandboxRow =
        row.metadata?.is_sandbox === true ||
        row.metadata?.paypal_mode === 'sandbox' ||
        tx.startsWith('SANDBOX') ||
        tx.startsWith('TEST-') ||
        /^sb-.*@.*\.example\.com$/i.test(email) ||
        email.includes('sandbox') ||
        customExcluded.includes(email);
      if (isSandboxRow) {
        hidden++;
        return false;
      }
      return true;
    });
    return { filteredSalesData: kept, excludedSandboxCount: hidden };
  }, [salesData, excludeSandbox, excludedEmailsInput]);

  useEffect(() => {
    fetchSalesData();
  }, [dateRange, customStart, customEnd, fontFilter, typeFilter]);

  useEffect(() => {
    fetchSubscribers();
  }, [subPage]);

  const fetchSalesData = async () => {
    setLoading(true);
    let query = supabase.from('admin_order_view').select('*');

    if (dateRange !== 'custom') {
      const now = new Date();
      let startDate = new Date();
      
      if (dateRange === 'weekly') startDate.setDate(now.getDate() - 7);
      else if (dateRange === 'monthly') startDate.setMonth(now.getMonth() - 1);
      else if (dateRange === 'yearly') startDate.setFullYear(now.getFullYear() - 1);
      
      query = query.gte('download_date', startDate.toISOString());
    } else if (customStart && customEnd) {
      query = query.gte('download_date', new Date(customStart).toISOString())
                   .lte('download_date', new Date(customEnd).toISOString());
    }

    if (fontFilter !== 'all') query = query.eq('font_name', fontFilter);
    if (typeFilter !== 'all') query = query.eq('download_type', typeFilter);

    const { data } = await query.order('download_date', { ascending: true });
    if (data) setSalesData(data as OrderData[]);
    setLoading(false);
  };

  const fetchSubscribers = async () => {
    const from = (subPage - 1) * itemsPerPage;
    const to = from + itemsPerPage - 1;
    const { data, count } = await supabase
      .from('fontsubscribers')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    
    if (data) {
      setSubscribers(data as SubscriberData[]);
      setSubCount(count || 0);
    }
  };

  const stats: StatsResult = useMemo(() => {
    const initialAccumulator = {
      revenueOverTime: {} as Record<string, number>,
      salesPerFont: {} as Record<string, { count: number; revenue: number }>,
      usageDist: {} as Record<string, number>,
      sourceDist: {} as Record<string, { paid: number; trial: number; revenue: number; total: number }>,
      paidCount: 0,
      trialCount: 0,
      paidEmailCounts: {} as Record<string, number>,
      trialEmails: {} as Record<string, { fonts: Set<string>; lastDate: string }>,
      totalRevenue: 0
    };

    const processed = filteredSalesData.reduce((acc, curr) => {
      const date = new Date(curr.download_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const price = curr.metadata?.price_at_purchase || 0;
      const emailKey = (curr.buyer_email || '').trim().toLowerCase();
      const isTrial = curr.download_type === 'trial';

      acc.revenueOverTime[date] = (acc.revenueOverTime[date] || 0) + price;
      if (!acc.salesPerFont[curr.font_name]) acc.salesPerFont[curr.font_name] = { count: 0, revenue: 0 };
      acc.salesPerFont[curr.font_name].count += 1;
      acc.salesPerFont[curr.font_name].revenue += price;

      curr.usages?.forEach((u: string) => {
        acc.usageDist[u] = (acc.usageDist[u] || 0) + 1;
      });

      const srcLabel = curr.metadata?.affiliate_ref
        ? `affiliate:${curr.metadata.affiliate_ref}`
        : (curr.metadata?.traffic_source || 'direct / legacy');
      if (!acc.sourceDist[srcLabel]) acc.sourceDist[srcLabel] = { paid: 0, trial: 0, revenue: 0, total: 0 };
      acc.sourceDist[srcLabel].total += 1;
      if (isTrial) {
        acc.sourceDist[srcLabel].trial += 1;
      } else {
        acc.sourceDist[srcLabel].paid += 1;
        acc.sourceDist[srcLabel].revenue += price;
      }

      if (isTrial) {
        acc.trialCount += 1;
        if (emailKey) {
          if (!acc.trialEmails[emailKey]) {
            acc.trialEmails[emailKey] = { fonts: new Set(), lastDate: curr.download_date };
          }
          acc.trialEmails[emailKey].fonts.add(curr.font_name);
          if (curr.download_date > acc.trialEmails[emailKey].lastDate) {
            acc.trialEmails[emailKey].lastDate = curr.download_date;
          }
        }
      } else {
        acc.paidCount += 1;
        if (emailKey) {
          acc.paidEmailCounts[emailKey] = (acc.paidEmailCounts[emailKey] || 0) + 1;
        }
      }

      acc.totalRevenue += price;
      return acc;
    }, initialAccumulator);

    const lineData: ChartPoint[] = Object.keys(processed.revenueOverTime).map(date => ({ 
      date, 
      amount: processed.revenueOverTime[date] 
    }));
    
    const barData: ChartPoint[] = Object.keys(processed.salesPerFont)
      .map(name => ({
        name,
        count: processed.salesPerFont[name].count,
        revenue: Number(processed.salesPerFont[name].revenue.toFixed(2))
      }))
      .sort((a, b) => (b.revenue || 0) - (a.revenue || 0) || (b.count || 0) - (a.count || 0))
      .slice(0, 10);
    
    const pieData: ChartPoint[] = Object.keys(processed.usageDist).map(name => ({ 
      name, 
      value: processed.usageDist[name] 
    }));

    const sourceData: SourceStat[] = Object.entries(processed.sourceDist)
      .map(([name, d]) => ({ name, paid: d.paid, trial: d.trial, revenue: Number(d.revenue.toFixed(2)), value: d.total }))
      .sort((a, b) => b.revenue - a.revenue || b.value - a.value)
      .slice(0, 10);

    const uniqueTrialEmails = Object.keys(processed.trialEmails);
    const convertedTrials = uniqueTrialEmails.filter(e => (processed.paidEmailCounts[e] || 0) > 0).length;
    const conversionRate = uniqueTrialEmails.length > 0
      ? Number(((convertedTrials / uniqueTrialEmails.length) * 100).toFixed(1))
      : 0;

    const uniqueBuyers = Object.keys(processed.paidEmailCounts);
    const repeatBuyers = uniqueBuyers.filter(e => processed.paidEmailCounts[e] > 1).length;
    const repeatBuyerRate = uniqueBuyers.length > 0
      ? Number(((repeatBuyers / uniqueBuyers.length) * 100).toFixed(1))
      : 0;

    const aov = processed.paidCount > 0 ? Number((processed.totalRevenue / processed.paidCount).toFixed(2)) : 0;

    const warmLeads: WarmLead[] = uniqueTrialEmails
      .filter(e => !processed.paidEmailCounts[e])
      .map(email => ({
        email,
        fonts: Array.from(processed.trialEmails[email].fonts).join('; '),
        lastDate: processed.trialEmails[email].lastDate
      }))
      .sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || ''));

    return {
      lineData,
      barData,
      pieData,
      sourceData,
      totalRevenue: processed.totalRevenue,
      paidCount: processed.paidCount,
      trialCount: processed.trialCount,
      aov,
      conversionRate,
      repeatBuyerRate,
      warmLeads
    };
  }, [filteredSalesData]);

  const exportWarmLeadsCSV = () => {
    if (stats.warmLeads.length === 0) return;
    const headers = ['Email', 'Trial Fonts', 'Last Trial Date'];
    const csv = [
      headers.join(','),
      ...stats.warmLeads.map(l => [l.email, `"${l.fonts.replace(/"/g, '""')}"`, l.lastDate].join(','))
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WARM_TRIAL_LEADS_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  const exportSubscribersCSV = () => {
    const headers = ['Email', 'Source', 'Status', 'Date'];
    const csv = [
      headers.join(','), 
      ...subscribers.map(s => [s.email, s.source, s.status, s.created_at].join(','))
    ].join('\n');
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ARCHIVE_SUBSCRIBERS_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  return (
    <div className="space-y-12 pb-20">
      {/* HEADER & FILTERS */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-8 border-b border-vintage-ink pb-8">
        <div className="space-y-1">
          <h2 className="text-3xl md:text-5xl font-script capitalize text-vintage-ink">Archive Insight</h2>
          <div className="flex items-center gap-2 text-vintage-accent">
            <TrendingUp size={16} />
            <p className="text-[11px] font-bold tracking-[0.2em] uppercase">
              Valuation: <span className="text-vintage-ink">${stats.totalRevenue.toLocaleString()}</span>
            </p>
          </div>
        </div>
        
        <div className="flex flex-wrap gap-3">
          <div className="flex gap-1 border border-vintage-ink p-1 bg-vintage-paper/50">
            <select 
              value={dateRange} 
              onChange={(e) => setDateRange(e.target.value)} 
              className="bg-transparent text-[10px] font-bold p-2 outline-none uppercase tracking-wider"
            >
              <option value="weekly">7 Days</option>
              <option value="monthly">30 Days</option>
              <option value="yearly">1 Year</option>
              <option value="custom">Custom</option>
            </select>

            {dateRange === 'custom' && (
              <div className="flex gap-1 border-l border-vintage-ink/20 pl-1">
                <input 
                  type="date" 
                  value={customStart} 
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="bg-transparent text-[9px] p-1 outline-none"
                />
                <input 
                  type="date" 
                  value={customEnd} 
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="bg-transparent text-[9px] p-1 outline-none"
                />
              </div>
            )}
          </div>

          <select value={fontFilter} onChange={(e) => setFontFilter(e.target.value)} className="border border-vintage-ink p-2 text-[10px] font-bold outline-none bg-transparent uppercase tracking-wider">
            <option value="all">All Fonts</option>
            {Array.from(new Set(salesData.map(d => d.font_name))).map(f => <option key={f} value={f}>{f}</option>)}
          </select>

          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="border border-vintage-ink p-2 text-[10px] font-bold outline-none bg-transparent uppercase tracking-wider">
            <option value="all">All Access</option>
            <option value="full">Full Archive</option>
            <option value="trial">Demo/Trial</option>
          </select>

          <label className="flex items-center gap-2 border border-vintage-ink px-3 py-2 text-[10px] font-bold uppercase tracking-wider bg-vintage-paper/50 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={excludeSandbox}
              onChange={(e) => setExcludeSandbox(e.target.checked)}
              className="accent-vintage-ink"
            />
            <span>Hide Sandbox{excludedSandboxCount > 0 ? ` (${excludedSandboxCount})` : ''}</span>
          </label>
        </div>
      </div>

      {excludeSandbox && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-[10px] font-mono text-vintage-ink/70 -mt-8">
          <span className="uppercase tracking-wider font-bold shrink-0">Exclude Test Emails (comma-separated):</span>
          <input
            type="text"
            value={excludedEmailsInput}
            onChange={(e) => handleExcludedEmailsChange(e.target.value)}
            placeholder="e.g. yourtest@gmail.com, dev@bombastype.com"
            className="flex-1 max-w-md border border-vintage-ink/30 bg-white/50 px-2.5 py-1 text-[10px] outline-none focus:border-vintage-ink"
          />
        </div>
      )}

      {/* KPI SUMMARY STRIP */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="border border-vintage-ink p-4 bg-white/40">
          <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-vintage-ink/60 block">Paid Orders</span>
          <span className="text-2xl font-mono font-bold text-vintage-ink mt-1 block">{stats.paidCount}</span>
        </div>
        <div className="border border-vintage-ink p-4 bg-white/40">
          <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-vintage-ink/60 block">Avg Order Value</span>
          <span className="text-2xl font-mono font-bold text-vintage-ink mt-1 block">${stats.aov}</span>
        </div>
        <div className="border border-vintage-ink p-4 bg-white/40">
          <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-vintage-ink/60 block">Trial Downloads</span>
          <span className="text-2xl font-mono font-bold text-vintage-ink mt-1 block">{stats.trialCount}</span>
        </div>
        <div className="border border-vintage-ink p-4 bg-white/40">
          <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-vintage-ink/60 block">Trial → Paid</span>
          <span className="text-2xl font-mono font-bold text-vintage-ink mt-1 block">{stats.conversionRate}%</span>
        </div>
        <div className="border border-vintage-ink p-4 bg-white/40 col-span-2 md:col-span-1 flex flex-col justify-between">
          <div>
            <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-vintage-ink/60 block">Repeat / Warm Leads</span>
            <span className="text-lg font-mono font-bold text-vintage-ink mt-1 block">{stats.repeatBuyerRate}% · {stats.warmLeads.length} leads</span>
          </div>
          {stats.warmLeads.length > 0 && (
            <button onClick={exportWarmLeadsCSV} className="mt-2 text-[9px] font-bold uppercase tracking-widest text-vintage-accent hover:underline flex items-center gap-1 cursor-pointer">
              <Download size={11}/> Export Warm Leads
            </button>
          )}
        </div>
      </div>

      {/* CHARTS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="vintage-card bg-white/40">
          <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] mb-8 flex items-center gap-3 text-vintage-accent">
            <Calendar size={14}/> Revenue Provenance
          </h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats.lineData}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e8e2d0" />
                <XAxis dataKey="date" fontSize={9} fontStyle="italic" axisLine={false} tickLine={false} />
                <YAxis fontSize={9} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#fdf6e3', border: '1px solid #2c241a', borderRadius: '0', fontSize: '10px' }}
                  itemStyle={{ color: '#2c241a', fontWeight: 'bold' }}
                />
                <Line 
                  type="monotone" 
                  dataKey="amount" 
                  stroke="#2c241a" 
                  strokeWidth={2} 
                  dot={{ r: 3, fill: '#fdf6e3', stroke: '#2c241a', strokeWidth: 1 }} 
                  activeDot={{ r: 5, fill: '#8b6b4a', stroke: '#2c241a', strokeWidth: 1 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="vintage-card bg-white/40">
          <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] mb-8 flex items-center gap-3 text-vintage-accent">
            <Filter size={14}/> License Distribution
          </h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={stats.pieData} innerRadius={60} outerRadius={90} paddingAngle={4} dataKey="value" stroke="none">
                  {stats.pieData.map((_entry: ChartPoint, index: number) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                   contentStyle={{ backgroundColor: '#fdf6e3', border: '1px solid #2c241a', borderRadius: '0', fontSize: '10px' }}
                />
                <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.1em', paddingTop: '20px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* TOP FONTS & TRAFFIC ATTRIBUTION */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="vintage-card bg-white/40">
          <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] mb-8 flex items-center gap-3 text-vintage-accent">
            <TrendingUp size={14}/> Top Fonts Performance (Revenue &amp; Orders)
          </h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.barData}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e8e2d0" />
                <XAxis dataKey="name" fontSize={9} axisLine={false} tickLine={false} interval={0} angle={-15} textAnchor="end" height={50} />
                <YAxis fontSize={9} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip contentStyle={{ backgroundColor: '#fdf6e3', border: '1px solid #2c241a', borderRadius: '0', fontSize: '10px' }} />
                <Bar dataKey="revenue" name="Revenue ($)" fill="#2c241a" />
                <Bar dataKey="count" name="Orders / Downloads" fill="#8b6b4a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="vintage-card bg-white/40">
          <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] mb-6 flex items-center gap-3 text-vintage-accent">
            <Filter size={14}/> Buyer &amp; Order Attribution (Google, DaFont, Direct)
          </h3>
          {stats.sourceData.length === 0 ? (
            <p className="text-xs italic text-vintage-ink/50">No order attribution data in this period.</p>
          ) : (
            <div className="space-y-5">
              <div className="space-y-2.5">
                {stats.sourceData.slice(0, 5).map((s, idx) => {
                  const maxVal = Math.max(...stats.sourceData.map(x => x.value), 1);
                  const pct = Math.round((s.value / maxVal) * 100);
                  return (
                    <div key={idx} className="space-y-1">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="font-bold">{s.name}</span>
                        <span className="text-vintage-ink/70">${s.revenue.toLocaleString()} · {s.paid} paid / {s.trial} trial</span>
                      </div>
                      <div className="w-full bg-vintage-ink/10 h-2 border border-vintage-ink/30">
                        <div className="bg-vintage-ink h-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="overflow-x-auto border-t border-vintage-ink/20 pt-4">
                <table className="w-full text-left text-[11px] font-mono">
                  <thead>
                    <tr className="border-b border-vintage-ink/30 text-vintage-ink/60 uppercase">
                      <th className="pb-2">Source</th>
                      <th className="pb-2 text-right">Paid</th>
                      <th className="pb-2 text-right">Trial</th>
                      <th className="pb-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-vintage-ink/10">
                    {stats.sourceData.map((s, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 font-bold">{s.name}</td>
                        <td className="py-1.5 text-right">{s.paid}</td>
                        <td className="py-1.5 text-right">{s.trial}</td>
                        <td className="py-1.5 text-right font-bold">${s.revenue.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SUBSCRIBERS SECTION */}
      <div className="space-y-8 pt-6">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
          <h3 className="text-3xl font-script capitalize flex items-center gap-4">
            <Users size={24} className="text-vintage-accent"/> Correspondence List
          </h3>
          <button onClick={exportSubscribersCSV} className="vintage-btn text-[9px] px-6 flex items-center gap-3">
            <Download size={14}/> Export Archive
          </button>
        </div>

        <div className="overflow-x-auto border border-vintage-ink">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-vintage-ink/5 border-b border-vintage-ink text-[10px] font-bold text-vintage-ink/60 uppercase tracking-widest">
                <th className="p-5">Subscriber Identity</th>
                <th className="p-5 text-center">Provenance</th>
                <th className="p-5 text-right">Registry Status</th>
              </tr>
            </thead>
            <tbody className="text-[11px] font-serif">
              {subscribers.map((s, i) => (
                <tr key={i} className="border-b border-vintage-ink/10 hover:bg-vintage-ink/2 transition-colors">
                  <td className="p-5 text-vintage-ink font-bold">{s.email}</td>
                  <td className="p-5 text-center italic opacity-60">{s.source}</td>
                  <td className="p-5 text-right">
                    <span className="text-[9px] uppercase tracking-widest font-bold px-3 py-1 border border-vintage-ink/20 text-vintage-accent">
                      {s.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {/* PAGINATION */}
        <div className="flex justify-center items-center gap-6 pt-6">
          <button 
            onClick={() => setSubPage(p => Math.max(1, p - 1))} 
            disabled={subPage === 1}
            className="p-2 border border-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper disabled:opacity-20 transition-all"
          >
            <ChevronLeft size={16}/>
          </button>
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-vintage-ink/60">
            Folio {subPage} <span className="mx-2">/</span> {Math.ceil(subCount/itemsPerPage)}
          </span>
          <button 
            onClick={() => setSubPage(p => p + 1)} 
            disabled={subPage >= Math.ceil(subCount/itemsPerPage)} 
            className="p-2 border border-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper disabled:opacity-20 transition-all"
          >
            <ChevronRight size={16}/>
          </button>
        </div>
      </div>
    </div>
  );
};

export default Statistics;