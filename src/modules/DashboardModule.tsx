import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw, ArrowRight, Calculator, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { apiFetch, formatINR, formatINRDecimal } from '../services/siddhiApi';
import { useAuth } from '../contexts/AuthContext';
import { t } from '../i18n/translations';
import { WorkspaceId } from '../components/IndustrialShell';

interface DashboardModuleProps {
  onNavigate: (ws: WorkspaceId) => void;
}

const PERSONAS = [
  { id: 'ADMIN', label: 'Management' },
  { id: 'HR_MANAGER', label: 'HR Office' },
  { id: 'TIME_OFFICE', label: 'Time Office' },
  { id: 'PAYROLL_OFFICER', label: 'Payroll' },
  { id: 'ACCOUNTS', label: 'Accounts' },
  { id: 'DEPT_HEAD', label: 'Dept Head' },
  { id: 'EMPLOYEE', label: 'Self-Service' },
];

export const DashboardModule: React.FC<DashboardModuleProps> = ({ onNavigate }) => {
  const { profile, lang } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [persona, setPersona] = useState<string>(profile?.role || 'ADMIN');

  // Interactive Industrial Worker Wage Simulator state
  const [simBasis, setSimBasis] = useState<'DAILY' | 'PIECE_RATE' | 'MONTHLY'>('PIECE_RATE');
  const [simDays, setSimDays] = useState(26);
  const [simDailyRate, setSimDailyRate] = useState(550);
  const [simUnitsPerDay, setSimUnitsPerDay] = useState(22);
  const [simPieceRate, setSimPieceRate] = useState(26);
  const [simMinFloor, setSimMinFloor] = useState(485);
  const [simTargetQty, setSimTargetQty] = useState(20);
  const [simIncentiveRate, setSimIncentiveRate] = useState(12);
  const [simOtHours, setSimOtHours] = useState(8);
  const [simPfEnabled, setSimPfEnabled] = useState(true);
  const [simEsiEnabled, setSimEsiEnabled] = useState(true);

  useEffect(() => {
    if (profile?.role) setPersona(profile.role);
  }, [profile?.role]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Wage Simulator Calculation (matches server payroll rules)
  const simCalc = (() => {
    let baseWages = 0;
    let floorTopUp = 0;
    let incentive = 0;

    if (simBasis === 'PIECE_RATE') {
      const dayPiece = simUnitsPerDay * simPieceRate;
      const dayTopUp = Math.max(0, simMinFloor - dayPiece);
      const dayInc = Math.max(0, simUnitsPerDay - simTargetQty) * simIncentiveRate;
      baseWages = dayPiece * simDays;
      floorTopUp = dayTopUp * simDays;
      incentive = dayInc * simDays;
    } else if (simBasis === 'DAILY') {
      baseWages = simDailyRate * simDays;
    } else {
      baseWages = simDailyRate * 26 * (simDays / 26);
    }

    const hourly = simDailyRate / 8;
    const otWages = simOtHours * hourly * 2;
    const gross = baseWages + floorTopUp + incentive + otWages;

    const pfBase = Math.min((baseWages + floorTopUp) * 0.9, 15000);
    const epfEmp = simPfEnabled ? Math.round(pfBase * 0.12) : 0;
    const epfEr = simPfEnabled ? Math.round(pfBase * 0.13) : 0;
    const esiEligible = simEsiEnabled && gross <= 21000;
    const esiEmp = esiEligible ? Math.ceil(gross * 0.0075) : 0;
    const esiEr = esiEligible ? Math.ceil(gross * 0.0325) : 0;
    const wbPt = gross <= 10000 ? 0 : gross <= 15000 ? 110 : gross <= 25000 ? 130 : gross <= 40000 ? 150 : 200;
    const lwf = 3;
    const totalDed = epfEmp + esiEmp + wbPt + lwf;
    const netPay = Math.max(0, gross - totalDed);
    const employerCtc = gross + epfEr + esiEr;

    return { baseWages, floorTopUp, incentive, otWages, gross, epfEmp, epfEr, esiEmp, esiEr, wbPt, lwf, totalDed, netPay, employerCtc };
  })();

  if (loading && !data) {
    return (
      <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading plant operations overview...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between">
        <span>{error}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 rounded-md bg-rose-600 text-white text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const s = data.summary;

  return (
    <div className="space-y-6">
      {/* Header Row & Persona Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Plant Operations &amp; Workforce Control</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Attendance Date {s.attendanceDate} · Currency INR (₹) · Timezone Asia/Kolkata
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#170E15] p-0.5 text-xs">
            {PERSONAS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPersona(p.id)}
                className={`px-2.5 py-1.5 rounded-xs font-medium transition-colors cursor-pointer ${
                  persona === p.id
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#170E15] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Top 4 Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'activeHeadcount')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono tabular-nums">{s.activeHeadcount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Sanctioned {s.sanctionedTotal}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>{s.openRequisitions} open requisitions</span>
            <button
              type="button"
              onClick={() => onNavigate('masters')}
              className="text-teal-700 dark:text-teal-400 font-medium inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              Directory <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'presentToday')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {s.presentCount}
            </span>
            <span className="text-xs font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {s.missingPunchCount} MP · {s.lateCount} Late
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Terminals online: {s.onlineDevices}/{s.totalDevices}</span>
            <button
              type="button"
              onClick={() => onNavigate('time-office')}
              className="text-teal-700 dark:text-teal-400 font-medium inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              Time Office <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'pendingApprovals')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {s.pendingApprovals}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {s.pendingLeaves} Lv · {s.pendingRegs} Reg · {s.pendingOt} OT
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>{s.complianceOtCount} OT compliance reviews</span>
            <button
              type="button"
              onClick={() => onNavigate('leave-overtime')}
              className="text-teal-700 dark:text-teal-400 font-medium inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              Review <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'netPayroll')}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono tabular-nums">
              {formatINR(data.latestPayrollTotals?.netPay || 0)}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {data.latestPeriod?.status || 'OPEN'}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Employer cost {formatINR(data.latestPayrollTotals?.employerCost || 0)}</span>
            <button
              type="button"
              onClick={() => onNavigate('payroll')}
              className="text-teal-700 dark:text-teal-400 font-medium inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              Payroll <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Persona Focus Strip */}
      <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold">
              {PERSONAS.find((p) => p.id === persona)?.label} Action Summary
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live operational priorities filtered for the selected plant role
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>Piece-Rate Pool: {formatINR(s.totalPieceRateWages)}</span>
            <span>Min-Wage Top-Up: {formatINR(s.totalMinWageTopUp)}</span>
            <span>OT Eligible: {Number(s.totalOtHours || 0).toFixed(1)}h</span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Shift Coverage */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Shift Coverage ({s.attendanceDate})
            </div>
            <div className="space-y-2.5">
              {(data.shiftCoverage || []).map((sh: any) => (
                <div
                  key={sh.code}
                  className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/70 last:border-0 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {sh.code} · {sh.name}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono">
                      {sh.timing} {sh.crossMidnight ? '· Overnight' : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400">{sh.present} Present</div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {sh.missingPunch} MP · {sh.late} Late
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Department Sanctioned vs Actual Strength */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Department Sanctioned vs Active
            </div>
            <div className="space-y-2.5">
              {(data.deptStrength || []).map((d: any) => {
                const pct = d.sanctioned > 0 ? Math.min(100, Math.round((d.actual / d.sanctioned) * 100)) : 0;
                return (
                  <div key={d.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{d.name}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                        {d.actual} / {d.sanctioned} ({d.present} in)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-teal-600 dark:bg-teal-500 rounded-full" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Statutory & Compliance Watchlist */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Compliance &amp; Workforce Alerts
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5 py-2 border-b border-slate-100 dark:border-slate-800/70">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {s.complianceOtCount} Overtime Compliance Flags
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Extra hours exceeding daily Factories Act threshold require HR legal sign-off.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 py-2 border-b border-slate-100 dark:border-slate-800/70">
                <Clock className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {data.upcomingRetirements?.length || 0} Upcoming Superannuations · {data.expiringLicences?.length || 0} Licence Renewals
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {data.expiringLicences?.length > 0
                      ? `Check ${data.expiringLicences[0].name} (${data.expiringLicences[0].licenceExpiryDate})`
                      : 'All contractor CLRA licences valid within 90-day horizon.'}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 py-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {s.openSeparations} Active Exit Clearances · {s.openHelpdesk} Open Tickets
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Mill notices: {data.announcements?.[0]?.title || 'No active mill circulars.'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Industrial Worker Wage & Statutory Simulator */}
      <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-sm font-semibold">{t(lang, 'simulateWages')}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Interactive live preview of Piece-Rate floor top-up, Factories Act 2x OT, EPF, ESIC, and West Bengal PT
              </p>
            </div>
          </div>
          <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
            {(['PIECE_RATE', 'DAILY', 'MONTHLY'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSimBasis(mode)}
                className={`px-3 py-1 rounded-xs font-medium cursor-pointer ${
                  simBasis === mode
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {mode.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Controls */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Payable Days</span>
              <input
                type="number"
                min={1}
                max={31}
                value={simDays}
                onChange={(e) => setSimDays(Number(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Daily Wage Rate (₹)</span>
              <input
                type="number"
                value={simDailyRate}
                onChange={(e) => setSimDailyRate(Number(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Approved OT (Hours)</span>
              <input
                type="number"
                min={0}
                value={simOtHours}
                onChange={(e) => setSimOtHours(Number(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
              />
            </label>

            {simBasis === 'PIECE_RATE' && (
              <>
                <label className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Accepted Units / Day</span>
                  <input
                    type="number"
                    value={simUnitsPerDay}
                    onChange={(e) => setSimUnitsPerDay(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Rate / Unit (₹)</span>
                  <input
                    type="number"
                    value={simPieceRate}
                    onChange={(e) => setSimPieceRate(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">WB Min Floor / Day (₹)</span>
                  <input
                    type="number"
                    value={simMinFloor}
                    onChange={(e) => setSimMinFloor(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Daily Target Qty</span>
                  <input
                    type="number"
                    value={simTargetQty}
                    onChange={(e) => setSimTargetQty(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Incentive / Excess Unit (₹)</span>
                  <input
                    type="number"
                    value={simIncentiveRate}
                    onChange={(e) => setSimIncentiveRate(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                  />
                </label>
              </>
            )}

            <div className="col-span-2 sm:col-span-3 flex items-center gap-6 pt-2">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simPfEnabled}
                  onChange={(e) => setSimPfEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>EPF Applicable (12% / 13%)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simEsiEnabled}
                  onChange={(e) => setSimEsiEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>ESIC Applicable (&le; ₹21,000)</span>
              </label>
            </div>
          </div>

          {/* Live Breakdown */}
          <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-4 lg:pt-0 lg:pl-6 text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Base / Piece Wages</span>
              <span className="font-mono tabular-nums font-medium">{formatINRDecimal(simCalc.baseWages)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">WB Min-Wage Floor Top-Up</span>
              <span className="font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400">
                +{formatINRDecimal(simCalc.floorTopUp)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Excess Target Incentive + 2x OT</span>
              <span className="font-mono tabular-nums font-medium">
                +{formatINRDecimal(simCalc.incentive + simCalc.otWages)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800 font-semibold">
              <span>Gross Earnings</span>
              <span className="font-mono tabular-nums">{formatINRDecimal(simCalc.gross)}</span>
            </div>
            <div className="flex justify-between text-rose-700 dark:text-rose-400">
              <span>Employee EPF + ESIC + WB PT + LWF</span>
              <span className="font-mono tabular-nums">-{formatINRDecimal(simCalc.totalDed)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-bold">
              <span>Net Take-Home Pay</span>
              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatINRDecimal(simCalc.netPay)}
              </span>
            </div>
            <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <span>Employer Statutory Share (Excluded from Net Pay)</span>
              <span className="font-mono tabular-nums">
                PF {formatINR(simCalc.epfEr)} + ESI {formatINR(simCalc.esiEr)} · Total CTC {formatINR(simCalc.employerCtc)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Category Distribution & Mill Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h3 className="text-sm font-semibold mb-3">Workforce Mix by Industrial Category</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 font-medium">Wage Basis</th>
                  <th className="py-2 font-medium text-right">Active Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(data.categoryBreakdown || []).map((c: any) => (
                  <tr key={c.code}>
                    <td className="py-2.5 font-medium">{c.name}</td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400 font-mono">{c.wageBasis}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h3 className="text-sm font-semibold mb-3">Mill Circulars &amp; Time Office Notices</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(data.announcements || []).map((a: any) => (
              <div key={a.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{a.title}</span>
                  <span className="text-[11px] font-mono text-slate-400">{a.audience}</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{a.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
