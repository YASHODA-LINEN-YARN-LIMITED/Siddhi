import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Download, FileText, Building2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { exportRowsToCsv, formatINRDecimal, formatINR } from '../services/siddhiApi';

interface SalarySlipAndBankPanelProps {
  periods: any[];
  results: any[];
  globalQuery: string;
  initialResultId?: string;
}

function numberToIndianWords(amount: number): string {
  const whole = Math.round(Math.max(0, Number(amount) || 0));
  if (whole === 0) return 'Rupees Zero Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return `${tens[t]}${o ? ` ${ones[o]}` : ''}`;
  };

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    if (h && rem) return `${ones[h]} Hundred ${twoDigits(rem)}`;
    if (h) return `${ones[h]} Hundred`;
    return twoDigits(rem);
  };

  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const rest = whole % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

export const SalarySlipAndBankPanel: React.FC<SalarySlipAndBankPanelProps> = ({
  periods,
  results,
  globalQuery,
  initialResultId,
}) => {
  const [subMode, setSubMode] = useState<'payslip' | 'rtgs'>('payslip');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>(
    periods[0]?.id ? String(periods[0].id) : ''
  );
  const [selectedResultId, setSelectedResultId] = useState<string>(initialResultId || '');

  useEffect(() => {
    if (!initialResultId) return;
    setSelectedResultId(initialResultId);
    setSubMode('payslip');
    const matched = results.find((r) => String(r.id) === initialResultId);
    if (matched?.payPeriodId) {
      setSelectedPeriodId(String(matched.payPeriodId));
    }
  }, [initialResultId, results]);

  // Company debit account details for Bank RTGS / NEFT Bulk File & Covering Letter
  const [companyName, setCompanyName] = useState('Yashoda Linen');
  const [debitBankName, setDebitBankName] = useState('State Bank of India — Commercial Branch, Kolkata');
  const [debitAccountNo, setDebitAccountNo] = useState('391004582019');
  const [valueDate, setValueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [transferMode, setTransferMode] = useState<'AUTO' | 'NEFT' | 'RTGS' | 'IFT'>('AUTO');
  const [narrationPrefix, setNarrationPrefix] = useState('SALARY');

  const q = globalQuery.trim().toLowerCase();

  const periodResults = useMemo(() => {
    const pid = selectedPeriodId ? Number(selectedPeriodId) : periods[0]?.id;
    return results.filter((r) => {
      const matchPeriod = !pid || r.payPeriodId === pid;
      const matchQuery =
        !q ||
        String(r.employeeName || '').toLowerCase().includes(q) ||
        String(r.employeeCode || '').toLowerCase().includes(q) ||
        String(r.payslipNo || '').toLowerCase().includes(q);
      return matchPeriod && matchQuery;
    });
  }, [results, periods, selectedPeriodId, q]);

  const activePeriod = useMemo(() => {
    const pid = selectedPeriodId ? Number(selectedPeriodId) : periods[0]?.id;
    return periods.find((p) => p.id === pid) || periods[0] || null;
  }, [periods, selectedPeriodId]);

  const activeSlip = useMemo(() => {
    if (selectedResultId) {
      const found = periodResults.find((r) => String(r.id) === selectedResultId);
      if (found) return found;
    }
    return periodResults[0] || null;
  }, [periodResults, selectedResultId]);

  const getPaymentMode = (netPay: number): string => {
    if (transferMode !== 'AUTO') return transferMode;
    return netPay >= 200000 ? 'RTGS' : 'NEFT';
  };

  const bankSummary = useMemo(() => {
    let totalNet = 0;
    let missingBankCount = 0;
    let rtgsCount = 0;
    let neftCount = 0;

    for (const r of periodResults) {
      const net = Number(r.netPay || 0);
      totalNet += net;
      if (!r.bankAccountMasked || !r.ifscCode) missingBankCount++;
      const m = getPaymentMode(net);
      if (m === 'RTGS') rtgsCount++;
      else neftCount++;
    }
    return { totalNet, missingBankCount, rtgsCount, neftCount };
  }, [periodResults, transferMode]);

  const handleDownloadBankCsv = () => {
    const columns = [
      'Sr No',
      'Payment Mode',
      'Debit Account No',
      'Beneficiary Name',
      'Beneficiary Account No',
      'Beneficiary IFSC Code',
      'Beneficiary Bank Name',
      'Net Salary Amount (INR)',
      'Value Date',
      'Payment Narration',
      'Employee Code',
      'Payslip No',
    ];
    const rows = periodResults.map((r, idx) => {
      const net = Number(r.netPay || 0);
      const mode = getPaymentMode(net);
      const narration = `${narrationPrefix} ${activePeriod?.periodCode || ''} ${r.employeeCode}`.trim();
      return [
        idx + 1,
        mode,
        debitAccountNo,
        r.employeeName,
        r.bankAccountMasked || 'MISSING_ACCOUNT',
        r.ifscCode || 'MISSING_IFSC',
        r.bankName || '-',
        net.toFixed(2),
        valueDate,
        narration,
        r.employeeCode,
        r.payslipNo,
      ];
    });
    const fileSlug = activePeriod?.periodCode || 'latest';
    exportRowsToCsv(`Yashoda-Linen-BANK-RTGS-NEFT-${fileSlug}.csv`, columns, rows);
  };

  const handleDownloadSingleSlipCsv = (slip: any) => {
    const sb = slip.calculationTrace?.salaryBreakup || null;
    const rows: Array<Array<string | number>> = [
      ['Company Name', companyName],
      ['Payslip No', slip.payslipNo],
      ['Pay Period', slip.periodName || activePeriod?.periodName || '-'],
      ['Employee Code', slip.employeeCode],
      ['Employee Name', slip.employeeName],
      ['Department', slip.departmentName || '-'],
      ['Designation', slip.designationName || '-'],
      ['Bank Name', slip.bankName || '-'],
      ['Account No', slip.bankAccountMasked || '-'],
      ['IFSC Code', slip.ifscCode || '-'],
      ['Payable Days', slip.payableDays],
      ['Basic Pay', Number(sb?.basicPay ?? slip.basicWage).toFixed(2)],
      ['Dearness Allowance (DA)', Number(sb?.daAllowance ?? slip.daAllowance).toFixed(2)],
      ['House Rent Allowance (HRA)', Number(sb?.hraAllowance ?? slip.hraAllowance).toFixed(2)],
      ['Conveyance Allowance', Number(sb?.conveyanceAllowance ?? 0).toFixed(2)],
      ['Medical Allowance', Number(sb?.medicalAllowance ?? 0).toFixed(2)],
      ['Special Allowance', Number(sb?.specialAllowance ?? 0).toFixed(2)],
      ['Other Allowance', Number(sb?.otherAllowance ?? 0).toFixed(2)],
      ['Shift Allowance', Number(slip.shiftAllowance || 0).toFixed(2)],
      ['Piece-Rate Wages', Number(slip.pieceRateWages || 0).toFixed(2)],
      ['Overtime Wages', Number(slip.overtimeWages || 0).toFixed(2)],
      ['Production Incentive', Number(slip.productionIncentive || 0).toFixed(2)],
      ['Gross Earnings', Number(slip.grossEarnings || 0).toFixed(2)],
      ['Employee EPF', Number(slip.epfEmployee || 0).toFixed(2)],
      ['Employee ESIC', Number(slip.esiEmployee || 0).toFixed(2)],
      ['West Bengal PT', Number(slip.professionalTax || 0).toFixed(2)],
      ['WB LWF', Number(slip.lwfEmployee || 0).toFixed(2)],
      ['TDS', Number(slip.tdsTax || 0).toFixed(2)],
      ['Loan Recovery', Number(slip.loanRecovery || 0).toFixed(2)],
      ['Canteen Recovery', Number(slip.canteenRecovery || 0).toFixed(2)],
      ['Total Deductions', Number(slip.totalDeductions || 0).toFixed(2)],
      ['Net Salary Payable', Number(slip.netPay || 0).toFixed(2)],
    ];
    exportRowsToCsv(`Yashoda-Linen-SalarySlip-${slip.employeeCode}-${slip.periodCode || 'pay'}.csv`, ['Field', 'Value'], rows);
  };

  // Extract detailed itemized earnings for the selected salary slip
  const slipBreakup = useMemo(() => {
    if (!activeSlip) return null;
    const sb = activeSlip.calculationTrace?.salaryBreakup;
    const hasDetailed = Boolean(sb?.configuredStructure);
    const earnings = [
      { label: 'Basic Pay', amount: Number(hasDetailed ? sb.basicPay : activeSlip.basicWage || 0) },
      { label: 'Dearness Allowance (DA)', amount: Number(hasDetailed ? sb.daAllowance : activeSlip.daAllowance || 0) },
      { label: 'House Rent Allowance (HRA)', amount: Number(hasDetailed ? sb.hraAllowance : activeSlip.hraAllowance || 0) },
      ...(hasDetailed
        ? [
            { label: 'Conveyance Allowance', amount: Number(sb.conveyanceAllowance || 0) },
            { label: 'Medical Allowance', amount: Number(sb.medicalAllowance || 0) },
            { label: 'Special Allowance', amount: Number(sb.specialAllowance || 0) },
            { label: 'Other / Mill Allowance', amount: Number(sb.otherAllowance || 0) },
          ]
        : []),
      { label: 'Shift Allowance', amount: Number(activeSlip.shiftAllowance || 0) },
      { label: 'Piece-Rate Production Wages', amount: Number(activeSlip.pieceRateWages || 0) },
      { label: 'Minimum Wage Floor Top-Up', amount: Number(activeSlip.minWageAdjustment || 0) },
      { label: 'Overtime Wages (Factories Act 2x)', amount: Number(activeSlip.overtimeWages || 0) },
      { label: 'Production Excess Incentive', amount: Number(activeSlip.productionIncentive || 0) },
    ].filter((row) => row.amount > 0);

    const deductions = [
      { label: 'Employee EPF (12%)', amount: Number(activeSlip.epfEmployee || 0) },
      { label: 'Employee ESIC (0.75%)', amount: Number(activeSlip.esiEmployee || 0) },
      { label: 'West Bengal Professional Tax', amount: Number(activeSlip.professionalTax || 0) },
      { label: 'WB Labour Welfare Fund (LWF)', amount: Number(activeSlip.lwfEmployee || 0) },
      { label: 'Income Tax (TDS)', amount: Number(activeSlip.tdsTax || 0) },
      { label: 'Salary Advance / Loan EMI', amount: Number(activeSlip.loanRecovery || 0) },
      { label: 'Canteen Meal Recovery', amount: Number(activeSlip.canteenRecovery || 0) },
    ].filter((row) => row.amount > 0);

    return { earnings, deductions };
  }, [activeSlip]);

  return (
    <div className="space-y-5">
      {/* Top Controls (hidden when printing) */}
      <div className="no-print bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubMode('payslip')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-semibold cursor-pointer ${
              subMode === 'payslip'
                ? 'bg-[#C82333] text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Official Salary Slips (PDF / Print)
          </button>
          <button
            type="button"
            onClick={() => setSubMode('rtgs')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-semibold cursor-pointer ${
              subMode === 'rtgs'
                ? 'bg-[#C82333] text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Bank RTGS / NEFT Salary Transfer File &amp; Letter
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-500 font-medium">Pay Period:</span>
          <select
            value={selectedPeriodId}
            onChange={(e) => {
              setSelectedPeriodId(e.target.value);
              setSelectedResultId('');
            }}
            className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C] font-medium"
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.periodName} ({p.periodCode} · {p.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      {periodResults.length === 0 ? (
        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center text-xs text-slate-500">
          No calculated payslips found for this pay period yet. Go to the <strong>Payroll Engine</strong> tab and click <strong>Run / Calc</strong> first.
        </div>
      ) : subMode === 'payslip' && activeSlip && slipBreakup ? (
        /* ==============================================================
           SUB-VIEW 1: OFFICIAL EMPLOYEE SALARY SLIP (PRINT / PDF)
           ============================================================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Employee Selector Sidebar (no-print) */}
          <div className="no-print lg:col-span-4 bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold">Employees ({periodResults.length})</span>
              <span className="text-slate-500">Select to preview slip</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[620px] overflow-y-auto">
              {periodResults.map((r) => {
                const selected = r.id === activeSlip.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedResultId(String(r.id))}
                    className={`w-full text-left px-4 py-3 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-rose-50 dark:bg-rose-950/35 border-l-3 border-l-[#C82333]'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {r.employeeCode} · {r.employeeName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {r.departmentName} · {r.payableDays} days
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">{formatINR(r.netPay)}</div>
                      <div className="text-[10px] text-slate-400">{r.paymentStatus}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Printable Formal A4 Salary Slip */}
          <div className="lg:col-span-8 space-y-3">
            <div className="no-print flex flex-wrap items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleDownloadSingleSlipCsv(activeSlip)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#170E15] font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Slip CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#C82333] hover:bg-[#A31927] text-white font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print / Save Salary Slip PDF
              </button>
            </div>

            <div className="print-sheet bg-white text-slate-900 border border-slate-300 rounded-lg overflow-hidden shadow-xs">
              <div className="prism-accent-bar h-1.5 w-full" />
              <div className="p-6 space-y-5 text-xs">
                {/* Slip Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
                  <div>
                    <h2 className="text-xl font-extrabold uppercase tracking-wide text-[#C82333]">
                      {companyName}
                    </h2>
                    <div className="text-sm font-bold tracking-tight text-slate-900 mt-0.5">
                      SALARY SLIP &amp; WAGE PAYMENT ADVICE
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Pay Period: <strong>{activeSlip.periodName || activePeriod?.periodName}</strong> ({activeSlip.periodStart || activePeriod?.periodStart} to {activeSlip.periodEnd || activePeriod?.periodEnd})
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] space-y-0.5">
                    <div className="font-bold text-slate-900">{activeSlip.payslipNo}</div>
                    <div className="text-slate-600">Status: {activeSlip.paymentStatus}</div>
                    {activeSlip.bankReference && (
                      <div className="text-emerald-700 font-semibold">Ref: {activeSlip.bankReference}</div>
                    )}
                  </div>
                </div>

                {/* Employee Metadata Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-2.5 gap-x-4 p-3.5 rounded-md bg-slate-50 border border-slate-200">
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Employee Name</div>
                    <div className="font-semibold text-slate-900">{activeSlip.employeeName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Emp Code / Ticket No</div>
                    <div className="font-mono font-semibold">{activeSlip.employeeCode} · {activeSlip.ticketNo}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Department / Designation</div>
                    <div className="font-medium">{activeSlip.departmentName} · {activeSlip.designationName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Bank Name &amp; IFSC</div>
                    <div className="font-mono">{activeSlip.bankName || '-'} ({activeSlip.ifscCode || '-'})</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Bank Account No</div>
                    <div className="font-mono font-semibold">{activeSlip.bankAccountMasked || 'Not Provided'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">UAN / ESIC IP No</div>
                    <div className="font-mono">{activeSlip.uanNumber || '-'} / {activeSlip.esicNumber || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Paid Days / LOP Days</div>
                    <div className="font-mono font-semibold">{activeSlip.payableDays} Paid / {activeSlip.lopDays} LOP</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Approved OT Hours</div>
                    <div className="font-mono">{activeSlip.approvedOtHours} hrs</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Wage Basis</div>
                    <div className="font-mono">{activeSlip.wageBasis} ({activeSlip.payCycle})</div>
                  </div>
                </div>

                {/* Earnings & Deductions Columns */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Earnings Table */}
                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 font-bold uppercase text-[11px] flex justify-between">
                      <span>Earnings Breakup</span>
                      <span>Amount (₹)</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {slipBreakup.earnings.map((row) => (
                        <div key={row.label} className="px-3 py-2 flex justify-between font-mono tabular-nums">
                          <span className="font-sans text-slate-700">{row.label}</span>
                          <span className="font-medium">{formatINRDecimal(row.amount)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-300 flex justify-between font-bold font-mono tabular-nums">
                      <span className="font-sans">Gross Earnings (A)</span>
                      <span>{formatINRDecimal(activeSlip.grossEarnings)}</span>
                    </div>
                  </div>

                  {/* Deductions Table */}
                  <div className="border border-slate-200 rounded-md overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 font-bold uppercase text-[11px] flex justify-between">
                        <span>Statutory &amp; Other Deductions</span>
                        <span>Amount (₹)</span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {slipBreakup.deductions.length > 0 ? (
                          slipBreakup.deductions.map((row) => (
                            <div key={row.label} className="px-3 py-2 flex justify-between font-mono tabular-nums">
                              <span className="font-sans text-slate-700">{row.label}</span>
                              <span className="font-medium text-rose-700">{formatINRDecimal(row.amount)}</span>
                            </div>
                          ))
                        ) : (
                          <div className="px-3 py-4 text-slate-400 text-center">No deductions for this period</div>
                        )}
                      </div>
                    </div>
                    <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-300 flex justify-between font-bold font-mono tabular-nums">
                      <span className="font-sans">Total Deductions (B)</span>
                      <span className="text-rose-700">{formatINRDecimal(activeSlip.totalDeductions)}</span>
                    </div>
                  </div>
                </div>

                {/* Net Pay Box */}
                <div className="p-4 rounded-md bg-emerald-50 border border-emerald-300 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase font-bold tracking-wider text-emerald-900">
                      Net Salary Payable (A − B)
                    </div>
                    <div className="text-[11px] text-emerald-800 mt-0.5 italic">
                      {numberToIndianWords(Number(activeSlip.netPay || 0))}
                    </div>
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-emerald-800">
                    {formatINRDecimal(activeSlip.netPay)}
                  </div>
                </div>

                {/* Employer Contributions & Signature Footer */}
                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
                  <div className="font-mono tabular-nums">
                    Employer Share (Excluded from Net): EPF {formatINRDecimal(activeSlip.epfEmployer)} · ESIC {formatINRDecimal(activeSlip.esiEmployer)} · Total CTC {formatINRDecimal(activeSlip.totalEmployerCost)}
                  </div>
                  <div className="font-medium text-slate-500">
                    Computer-generated payslip · {companyName} (SIDDHI HRMS)
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ==============================================================
           SUB-VIEW 2: BANK RTGS / NEFT BULK UPLOAD SHEET & COVERING LETTER
           ============================================================== */
        <div className="space-y-5">
          {/* Editable Company Debit Configuration (no-print) */}
          <div className="no-print bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Bank RTGS / NEFT Salary Disbursement Package</h3>
                <p className="text-[11px] text-slate-500">
                  Configure your company debit account below, then download the Corporate Banking Bulk CSV (for SBI/HDFC/ICICI/Axis portal upload) or print the signed Bank RTGS/NEFT Covering Letter.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadBankCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#C82333] hover:bg-[#A31927] text-white font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download Bank RTGS / NEFT CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#170E15] font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Bank Covering Letter &amp; Schedule
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <label className="space-y-1 lg:col-span-2">
                <span className="text-[11px] font-medium text-slate-500">Company / Mill Name</span>
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C]"
                />
              </label>
              <label className="space-y-1 lg:col-span-2">
                <span className="text-[11px] font-medium text-slate-500">Company Debit Bank &amp; Branch</span>
                <input
                  value={debitBankName}
                  onChange={(e) => setDebitBankName(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Company Debit A/c No</span>
                <input
                  value={debitAccountNo}
                  onChange={(e) => setDebitAccountNo(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Value / Transfer Date</span>
                <input
                  type="date"
                  value={valueDate}
                  onChange={(e) => setValueDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C] font-mono"
                />
              </label>
              <label className="space-y-1 lg:col-span-2">
                <span className="text-[11px] font-medium text-slate-500">Transfer Mode Rule</span>
                <select
                  value={transferMode}
                  onChange={(e) => setTransferMode(e.target.value as any)}
                  className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C]"
                >
                  <option value="AUTO">Auto (RTGS ≥ ₹2,00,000 / NEFT &lt; ₹2,00,000)</option>
                  <option value="RTGS">Force All RTGS</option>
                  <option value="NEFT">Force All NEFT</option>
                  <option value="IFT">Intra-Bank Fund Transfer (IFT)</option>
                </select>
              </label>
              <label className="space-y-1 lg:col-span-2">
                <span className="text-[11px] font-medium text-slate-500">Bank Statement Narration Prefix</span>
                <input
                  value={narrationPrefix}
                  onChange={(e) => setNarrationPrefix(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C] font-mono"
                />
              </label>
              <div className="lg:col-span-2 flex items-end">
                {bankSummary.missingBankCount > 0 ? (
                  <div className="w-full px-3 py-2 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{bankSummary.missingBankCount} employee(s) missing Bank A/c or IFSC</span>
                  </div>
                ) : (
                  <div className="w-full px-3 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>All {periodResults.length} beneficiaries have Bank A/c &amp; IFSC verified</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Printable Formal Bank RTGS / NEFT Covering Letter + Beneficiary Schedule */}
          <div className="print-sheet bg-white text-slate-900 border border-slate-300 rounded-lg overflow-hidden shadow-xs">
            <div className="prism-accent-bar h-1.5 w-full" />
            <div className="p-6 space-y-5 text-xs">
              {/* Letterhead & Addressee */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
                <div>
                  <div className="text-base font-bold tracking-tight">{companyName}</div>
                  <div className="text-[11px] text-slate-600">
                    Salary Disbursement Authorization — Bulk RTGS / NEFT Payment Advice
                  </div>
                </div>
                <div className="text-right font-mono text-[11px]">
                  <div>Date: <strong>{valueDate}</strong></div>
                  <div>Pay Period: <strong>{activePeriod?.periodName || '-'}</strong></div>
                </div>
              </div>

              <div className="space-y-2 leading-relaxed">
                <div>
                  <strong>To,</strong>
                  <br />
                  The Branch Manager,
                  <br />
                  {debitBankName}
                </div>
                <div className="pt-1 font-semibold underline">
                  Subject: Authorization for Bulk Salary Credit via RTGS / NEFT for {activePeriod?.periodName || 'Monthly Payroll'}
                </div>
                <p className="text-slate-700">
                  Dear Sir / Madam, please debit our Current / Cash Credit Account No.{' '}
                  <strong className="font-mono">{debitAccountNo}</strong> for a total sum of{' '}
                  <strong className="font-mono">{formatINRDecimal(bankSummary.totalNet)}</strong> ({numberToIndianWords(bankSummary.totalNet)}) on value date{' '}
                  <strong className="font-mono">{valueDate}</strong> and credit the individual employee bank accounts listed in the beneficiary schedule below ({periodResults.length} beneficiaries: {bankSummary.rtgsCount} RTGS, {bankSummary.neftCount} NEFT).
                </p>
              </div>

              {/* Beneficiary Schedule Table */}
              <div className="overflow-x-auto border border-slate-300 rounded-md">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-100 border-b border-slate-300 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">#</th>
                      <th className="px-3 py-2 font-semibold">Mode</th>
                      <th className="px-3 py-2 font-semibold">Emp Code</th>
                      <th className="px-3 py-2 font-semibold">Beneficiary Name</th>
                      <th className="px-3 py-2 font-semibold">Bank Name</th>
                      <th className="px-3 py-2 font-semibold">Account Number</th>
                      <th className="px-3 py-2 font-semibold">IFSC Code</th>
                      <th className="px-3 py-2 font-semibold text-right">Net Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    {periodResults.map((r, idx) => {
                      const net = Number(r.netPay || 0);
                      const mode = getPaymentMode(net);
                      const incomplete = !r.bankAccountMasked || !r.ifscCode;
                      return (
                        <tr key={r.id} className={incomplete ? 'bg-amber-50' : ''}>
                          <td className="px-3 py-2">{idx + 1}</td>
                          <td className="px-3 py-2 font-bold text-[#8F1D58]">{mode}</td>
                          <td className="px-3 py-2">{r.employeeCode}</td>
                          <td className="px-3 py-2 font-sans font-semibold text-slate-900">{r.employeeName}</td>
                          <td className="px-3 py-2 font-sans">{r.bankName || '—'}</td>
                          <td className="px-3 py-2">{r.bankAccountMasked || 'MISSING'}</td>
                          <td className="px-3 py-2">{r.ifscCode || 'MISSING'}</td>
                          <td className="px-3 py-2 text-right font-bold">{formatINRDecimal(net)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-400 font-bold font-mono tabular-nums">
                      <td colSpan={7} className="px-3 py-2.5 text-right font-sans">
                        TOTAL NET SALARY TRANSFER ({periodResults.length} Employees)
                      </td>
                      <td className="px-3 py-2.5 text-right text-emerald-800 text-xs">
                        {formatINRDecimal(bankSummary.totalNet)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Authorized Signatory Block */}
              <div className="pt-8 grid grid-cols-2 gap-8 text-[11px]">
                <div>
                  <div className="border-t border-slate-400 pt-2 font-semibold">Prepared By (Payroll / Accounts Officer)</div>
                  <div className="text-slate-500">{companyName} Payroll Desk</div>
                </div>
                <div className="text-right">
                  <div className="border-t border-slate-400 pt-2 font-semibold">Authorized Signatory ({companyName})</div>
                  <div className="text-slate-500">Company Seal &amp; Director / Manager Signature</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
