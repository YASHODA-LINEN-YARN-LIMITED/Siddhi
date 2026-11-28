import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarClock,
  Hammer,
  IndianRupee,
  ShieldAlert,
  FileSpreadsheet,
  Search,
  Sun,
  Moon,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Factory,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { LangCode, t } from '../i18n/translations';

export type WorkspaceId =
  | 'dashboard'
  | 'masters'
  | 'time-office'
  | 'leave-overtime'
  | 'wages'
  | 'payroll'
  | 'welfare'
  | 'reports';

interface IndustrialShellProps {
  activeWorkspace: WorkspaceId;
  onSelectWorkspace: (id: WorkspaceId) => void;
  globalQuery: string;
  onGlobalQueryChange: (q: string) => void;
  children: React.ReactNode;
}

const PERSONA_ROLES = [
  { value: 'ADMIN', label: 'Plant Admin' },
  { value: 'HR_MANAGER', label: 'HR Manager' },
  { value: 'TIME_OFFICE', label: 'Time Office' },
  { value: 'PAYROLL_OFFICER', label: 'Payroll Officer' },
  { value: 'ACCOUNTS', label: 'Accounts & Finance' },
  { value: 'DEPT_HEAD', label: 'Dept Head' },
  { value: 'EMPLOYEE', label: 'Employee Self-Service' },
];

export const IndustrialShell: React.FC<IndustrialShellProps> = ({
  activeWorkspace,
  onSelectWorkspace,
  globalQuery,
  onGlobalQueryChange,
  children,
}) => {
  const { profile, lang, signOut, updatePreferences } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem('siddhi_theme');
    if (saved === 'dark') {
      setDark(true);
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    window.localStorage.setItem('siddhi_theme', next ? 'dark' : 'light');
  };

  const navItems: Array<{ id: WorkspaceId; label: string; sub: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: t(lang, 'navDashboard'), sub: 'KPIs & Simulator', icon: LayoutDashboard },
    { id: 'masters', label: t(lang, 'navMasters'), sub: 'Org, Staff & Hiring', icon: Users },
    { id: 'time-office', label: t(lang, 'navTimeOffice'), sub: 'ADMS, Shifts & Gate', icon: Clock },
    { id: 'leave-overtime', label: t(lang, 'navLeaveOt'), sub: 'Ledger & Factories OT', icon: CalendarClock },
    { id: 'wages', label: t(lang, 'navWages'), sub: 'Production & Labour', icon: Hammer },
    { id: 'payroll', label: t(lang, 'navPayroll'), sub: 'PF/ESI/PT & Journals', icon: IndianRupee },
    { id: 'welfare', label: t(lang, 'navWelfare'), sub: 'Canteen, PPE & F&F', icon: ShieldAlert },
    { id: 'reports', label: t(lang, 'navReports'), sub: 'MIS Exports & Logs', icon: FileSpreadsheet },
  ];

  const activeItem = navItems.find((n) => n.id === activeWorkspace) || navItems[0];

  const handleNavClick = (id: WorkspaceId) => {
    onSelectWorkspace(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#FCF9FA] dark:bg-[#0D070C] text-[#1B0B15] dark:text-[#FAF5F7]">
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-[#1B0B15]/50 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Collapsible Navigation Rail */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col bg-white dark:bg-[#170E15] border-r border-slate-200 dark:border-slate-800 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[258px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-[3px] w-full prism-accent-bar shrink-0" />

        {/* Brand Header */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-8 h-8 rounded-md overflow-hidden bg-[#1B0B15] flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700">
              <img
                src="./assets/aistudio/pexels-diva-33501878_17b6b411.jpg"
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
              <Factory className="relative z-10 w-4 h-4 text-white drop-shadow-xs" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight truncate">{t(lang, 'brand')}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t(lang, 'subtitle')}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeWorkspace;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#C82333] dark:text-[#F45B4B]' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                {!collapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] leading-tight truncate">{item.label}</div>
                    <div className="text-[11px] font-normal text-slate-400 dark:text-slate-500 truncate mt-0.5">
                      {item.sub}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Signed-in Administrator Footer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">
                  {profile?.displayName || 'Admin'}
                </div>
                <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 truncate">
                  {profile?.role || 'ADMIN'}
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                title={t(lang, 'signOut')}
                className="p-1.5 rounded-md text-slate-400 hover:text-[#C82333] dark:hover:text-[#F45B4B] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={signOut}
              title={t(lang, 'signOut')}
              className="w-full flex justify-center p-2 rounded-md text-slate-400 hover:text-[#C82333] dark:hover:text-[#F45B4B] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="no-print h-[3px] w-full prism-accent-bar shrink-0" />

        {/* Top Utility Header */}
        <header className="no-print sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#170E15]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500 font-medium">
                Single-Mill Plant
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Global Quick Filter */}
            <div className="relative hidden md:block w-56 lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalQuery}
                onChange={(e) => onGlobalQueryChange(e.target.value)}
                placeholder={t(lang, 'searchPlaceholder')}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
              />
            </div>

            {/* Persona Role Switcher */}
            <select
              aria-label="Workspace Persona"
              value={profile?.role || 'ADMIN'}
              onChange={(e) => updatePreferences({ role: e.target.value })}
              className="hidden sm:block text-xs px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-teal-600 cursor-pointer"
            >
              {PERSONA_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>

            {/* Language Switcher: English / Bengali / Hindi */}
            <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-[11px] font-medium">
              {(['en', 'bn', 'hi'] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => updatePreferences({ preferredLang: code })}
                  className={`px-2 py-1 rounded-xs transition-colors cursor-pointer ${
                    lang === code
                      ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-2xs font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {code === 'en' ? 'EN' : code === 'bn' ? 'বাং' : 'हिं'}
                </button>
              ))}
            </div>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
