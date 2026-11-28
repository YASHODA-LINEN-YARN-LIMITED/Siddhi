import React, { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SignInGate } from './components/SignInGate';
import { IndustrialShell, WorkspaceId } from './components/IndustrialShell';
import { DashboardModule } from './modules/DashboardModule';
import { MastersEmployeesModule } from './modules/MastersEmployeesModule';
import { TimeOfficeModule } from './modules/TimeOfficeModule';
import { LeaveOvertimeModule } from './modules/LeaveOvertimeModule';
import { WagesContractorsModule } from './modules/WagesContractorsModule';
import { PayrollStatutoryModule } from './modules/PayrollStatutoryModule';
import { WelfareTalentExitModule } from './modules/WelfareTalentExitModule';
import { ReportsAuditModule } from './modules/ReportsAuditModule';

const AppWorkspace: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>('dashboard');
  const [globalQuery, setGlobalQuery] = useState('');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FCF9FA] dark:bg-[#0D070C] text-sm text-[#6E5564] dark:text-[#B89EAD]">
        Loading SIDDHI HRMS...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <SignInGate />;
  }

  return (
    <IndustrialShell
      activeWorkspace={activeWorkspace}
      onSelectWorkspace={setActiveWorkspace}
      globalQuery={globalQuery}
      onGlobalQueryChange={setGlobalQuery}
    >
      {activeWorkspace === 'dashboard' && <DashboardModule onNavigate={setActiveWorkspace} />}
      {activeWorkspace === 'masters' && <MastersEmployeesModule globalQuery={globalQuery} />}
      {activeWorkspace === 'time-office' && <TimeOfficeModule globalQuery={globalQuery} />}
      {activeWorkspace === 'leave-overtime' && <LeaveOvertimeModule globalQuery={globalQuery} />}
      {activeWorkspace === 'wages' && <WagesContractorsModule globalQuery={globalQuery} />}
      {activeWorkspace === 'payroll' && <PayrollStatutoryModule globalQuery={globalQuery} />}
      {activeWorkspace === 'welfare' && <WelfareTalentExitModule />}
      {activeWorkspace === 'reports' && <ReportsAuditModule />}
    </IndustrialShell>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppWorkspace />
    </AuthProvider>
  );
}
