import React, { useState } from 'react';
import { Factory, Lock, User, Eye, EyeOff, ShieldCheck, Clock, Calculator, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const SignInGate: React.FC = () => {
  const { signInWithPassword, setupAdminAccount, needsSetup, authError } = useAuth();
  const [username, setUsername] = useState('Admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (needsSetup) {
        await setupAdminAccount(username, password);
      } else {
        await signInWithPassword(username, password);
      }
    } catch {
      // Error surfaced via authError
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FCF9FA] dark:bg-[#0D070C] text-[#1B0B15] dark:text-[#FAF5F7] flex flex-col lg:flex-row">
      {/* Left Hero Panel — Framed with the user's Prism Silk Ribbon artwork */}
      <div className="relative lg:w-[54%] overflow-hidden flex flex-col justify-between p-10 lg:p-16 border-b lg:border-b-0 lg:border-r border-[#EAE0E5] dark:border-[#2E1D2A] bg-[#180912] text-white">
        <img
          src="/assets/aistudio/pexels-diva-33501878_17b6b411.jpg"
          alt="SIDDHI HRMS Prism Theme Backdrop"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#1B0914]/90 via-[#2D0D20]/75 to-[#062417]/85" />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#C82333] flex items-center justify-center shadow-sm">
              <Factory className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">SIDDHI HRMS</div>
              <div className="text-xs text-rose-100/80">Enterprise Industrial Workforce &amp; Payroll</div>
            </div>
          </div>

          <h1 className="mt-14 text-3xl lg:text-4xl font-bold tracking-tight leading-tight max-w-xl text-white">
            Single-Mill Industrial Attendance, Piece-Rate Wages &amp; Statutory Payroll
          </h1>
          <p className="mt-4 text-sm text-rose-50/85 leading-relaxed max-w-lg">
            Precision shift control for continuous manufacturing plants — covering Permanent, Badli, Casual, and Contract workers from biometric punches to West Bengal statutory compliance and bank disbursement.
          </p>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-xl">
            <div className="border-t border-white/20 pt-4">
              <div className="flex items-center gap-2 text-[#FF8A7A] text-xs font-semibold uppercase tracking-wider">
                <Clock className="w-4 h-4" /> Time Office &amp; Shifts
              </div>
              <p className="mt-1.5 text-xs text-rose-50/80 leading-relaxed">
                Cross-midnight C-Shift attendance, ADMS biometric ingestion, Badli replacement rosters, and missing-punch regularisation.
              </p>
            </div>
            <div className="border-t border-white/20 pt-4">
              <div className="flex items-center gap-2 text-[#52E595] text-xs font-semibold uppercase tracking-wider">
                <Calculator className="w-4 h-4" /> Wages &amp; Incentives
              </div>
              <p className="mt-1.5 text-xs text-rose-50/80 leading-relaxed">
                Piece-rate production with automatic minimum-wage floor top-up, excess-target incentives, and Factories Act 2x overtime.
              </p>
            </div>
            <div className="border-t border-white/20 pt-4">
              <div className="flex items-center gap-2 text-[#FF8A7A] text-xs font-semibold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" /> Statutory &amp; Audit
              </div>
              <p className="mt-1.5 text-xs text-rose-50/80 leading-relaxed">
                Configurable EPF/PF Trust, ESIC, West Bengal PT slabs, LWF, balanced Dr/Cr payroll journals, and calculation traces.
              </p>
            </div>
            <div className="border-t border-white/20 pt-4">
              <div className="flex items-center gap-2 text-[#52E595] text-xs font-semibold uppercase tracking-wider">
                <Users className="w-4 h-4" /> Full Workforce Lifecycle
              </div>
              <p className="mt-1.5 text-xs text-rose-50/80 leading-relaxed">
                Manpower requisitions, candidate conversion, onboarding, transactional leave ledger, safety, canteen, and F&amp;F settlements.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-12 pt-6 border-t border-white/15 text-xs text-rose-100/75 flex items-center justify-between">
          <span>IST (Asia/Kolkata) · INR (₹)</span>
          <span>English · বাংলা · हिन्दी</span>
        </div>
      </div>

      {/* Right Username & Password Sign-In Panel */}
      <div className="flex-1 flex flex-col justify-between bg-[#FCF9FA] dark:bg-[#0D070C]">
        <div className="h-1 w-full prism-accent-bar" />

        <div className="flex-1 flex items-center justify-center p-8 lg:p-16">
          <div className="w-full max-w-sm bg-white dark:bg-[#170E15] border border-[#EAE0E5] dark:border-[#2E1D2A] rounded-xl p-7 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#C82333] dark:text-[#F45B4B]">
              {needsSetup ? 'First-Run Setup' : 'Plant Administrator Portal'}
            </div>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-[#1B0B15] dark:text-[#FAF5F7]">
              {needsSetup ? 'Create Admin Password' : 'Sign in to SIDDHI HRMS'}
            </h2>
            <p className="mt-1.5 text-xs text-[#6E5564] dark:text-[#B89EAD] leading-relaxed">
              {needsSetup
                ? 'Set up your primary administrator account to unlock the workforce and payroll console.'
                : 'Enter your administrator username and password to access HR, Time Office, Payroll, and Accounts.'}
            </p>

            {authError && (
              <div className="mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                {authError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="siddhi-username" className="block text-xs font-semibold text-[#503A47] dark:text-[#D5C4CD]">
                  Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#99808E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="siddhi-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Admin"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg bg-[#FAF6F8] dark:bg-[#10080E] border border-[#E8DCE2] dark:border-[#2E1D2A] text-[#1B0B15] dark:text-[#FAF5F7] placeholder:text-[#99808E] focus:outline-none focus:border-[#C82333]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="siddhi-password" className="block text-xs font-semibold text-[#503A47] dark:text-[#D5C4CD]">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#99808E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="siddhi-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg bg-[#FAF6F8] dark:bg-[#10080E] border border-[#E8DCE2] dark:border-[#2E1D2A] text-[#1B0B15] dark:text-[#FAF5F7] placeholder:text-[#99808E] focus:outline-none focus:border-[#C82333]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#99808E] hover:text-[#1B0B15] dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-[#C82333] hover:bg-[#A81B35] disabled:opacity-60 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
              >
                {submitting ? 'Signing in...' : needsSetup ? 'Initialize Admin Account' : 'Sign In'}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-[#F4ECF0] dark:border-[#281723] flex items-center justify-between text-[11px] text-[#6E5564] dark:text-[#99808E]">
              <span>Role-based session security</span>
              <span className="font-mono text-[#009A49] dark:text-[#22C572] font-medium">Direct Login</span>
            </div>
          </div>
        </div>

        <div className="px-8 py-4 text-center text-[11px] text-[#99808E]">
          SIDDHI HRMS · Single-Mill Industrial Workforce &amp; Payroll
        </div>
      </div>
    </div>
  );
};
