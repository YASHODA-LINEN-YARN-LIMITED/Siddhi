import React, { useEffect, useState, useCallback } from 'react';
import { Download, Printer, FileSpreadsheet, ShieldCheck, KeyRound } from 'lucide-react';
import { apiFetch, exportRowsToCsv } from '../services/siddhiApi';

const REPORT_CATALOG = [
  { id: 'salary-register', label: 'Wage & Salary Register' },
  { id: 'employee-register', label: 'Employee Master (Form-A)' },
  { id: 'muster-roll', label: 'Daily Attendance & Muster Roll' },
  { id: 'overtime-register', label: 'Factories Act OT Register' },
  { id: 'piece-rate-register', label: 'Piece-Rate & Min-Wage Sheet' },
  { id: 'pf-ecr', label: 'EPF / PF Trust ECR' },
  { id: 'esi-register', label: 'ESIC Contribution Register' },
  { id: 'mp-pt-register', label: 'Madhya Pradesh PT & LWF Register' },
  { id: 'bank-advice', label: 'NEFT Bank Payment Advice' },
  { id: 'payroll-journal', label: 'Payroll Journal Voucher (Dr/Cr)' },
];

export const ReportsAuditModule: React.FC = () => {
  const [tab, setTab] = useState<'reports' | 'audit'>('reports');
  const [selectedReport, setSelectedReport] = useState('salary-register');
  const [reportData, setReportData] = useState<{ title: string; columns: string[]; rows: any[][] } | null>(null);
  const [auditData, setAuditData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadReport = useCallback(async (type: string) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/reports/${type}`);
      setReportData(res);
    } catch (err) {
      console.error('Report load error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/admin/audit');
      setAuditData(res);
    } catch (err) {
      console.error('Audit load error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'reports') loadReport(selectedReport);
    else loadAudit();
  }, [tab, selectedReport, loadReport, loadAudit]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwdForm),
      });
      setPwdMsg({ type: 'ok', text: 'Administrator password updated securely.' });
      setPwdForm({ currentPassword: '', newPassword: '' });
      await loadAudit();
    } catch (err: any) {
      setPwdMsg({ type: 'err', text: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex gap-1.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('reports')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md cursor-pointer ${
              tab === 'reports' ? 'bg-teal-700 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Statutory &amp; MIS Reports
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md cursor-pointer ${
              tab === 'audit' ? 'bg-teal-700 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Security &amp; Audit Trail
          </button>
        </div>

        {tab === 'reports' && reportData && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => exportRowsToCsv(`yashoda-linen-${selectedReport}`, reportData.columns, reportData.rows)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#170E15] text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print Sheet
            </button>
          </div>
        )}
      </div>

      {/* REPORTS VIEW */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap gap-1.5">
            {REPORT_CATALOG.map((rep) => (
              <button
                key={rep.id}
                type="button"
                onClick={() => setSelectedReport(rep.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                  selectedReport === rep.id
                    ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#170E15] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {rep.label}
              </button>
            ))}
          </div>

          <div className="print-sheet bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#C82333] dark:text-[#F45B4B]">
                  Yashoda Linen
                </div>
                <h3 className="text-sm font-semibold">{reportData?.title || 'Generating report...'}</h3>
              </div>
              <span className="text-xs font-mono text-slate-500">{reportData?.rows?.length || 0} rows</span>
            </div>

            {loading ? (
              <div className="p-10 text-center text-xs text-slate-500">Preparing statutory register...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      {(reportData?.columns || []).map((col, idx) => (
                        <th key={idx} className="px-3 py-2.5 font-medium whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                    {(reportData?.rows || []).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {reportData && reportData.rows.length === 0 && (
                      <tr>
                        <td colSpan={reportData.columns.length} className="px-4 py-8 text-center text-slate-400 font-sans">
                          No records available for this register yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AUDIT TRAIL & PASSWORD SECURITY VIEW */}
      {tab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              Immutable Audit Log (HR, Attendance Locks, Statutory &amp; Payroll Events)
            </div>
            <div className="max-h-[540px] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Timestamp</th>
                    <th className="px-4 py-2.5 font-medium">Actor</th>
                    <th className="px-4 py-2.5 font-medium">Module / Action</th>
                    <th className="px-4 py-2.5 font-medium">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(auditData?.logs || []).map((l: any) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2 font-mono text-[11px] whitespace-nowrap text-slate-500">
                        {new Date(l.eventAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </td>
                      <td className="px-4 py-2">
                        <div className="font-medium">{l.actorName}</div>
                        <div className="font-mono text-[10px] text-slate-500">{l.actorRole}</div>
                      </td>
                      <td className="px-4 py-2 font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                        {l.moduleCode} · {l.action}
                      </td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{l.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Change Administrator Password
              </div>
              {pwdMsg && (
                <div
                  className={`p-2.5 rounded-md text-xs border ${
                    pwdMsg.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {pwdMsg.text}
                </div>
              )}
              <form onSubmit={handleChangePassword} className="space-y-2.5 text-xs">
                <input
                  type="password"
                  required
                  placeholder="Current Password"
                  value={pwdForm.currentPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="New Password (min 8 characters)"
                  value={pwdForm.newPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
                >
                  Update Password
                </button>
              </form>
            </div>

            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold">Authorized Platform Users</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {(auditData?.users || []).map((u: any) => (
                  <div key={u.id} className="py-2.5">
                    <div className="font-semibold">{u.displayName}</div>
                    <div className="text-slate-500">{u.email}</div>
                    <div className="font-mono text-[11px] text-teal-700 dark:text-teal-400 mt-0.5">
                      Role: {u.role} · Lang: {u.preferredLang?.toUpperCase()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
