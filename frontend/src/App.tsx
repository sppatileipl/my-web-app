import { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Layout, REQUEST_VIEW } from './components/Layout';
import { RequestsPage } from './pages/RequestsPage';
import { RequestFormPage } from './pages/RequestFormPage';
import { RequestDetailPage } from './pages/RequestDetailPage';
import { SamplesPage } from './pages/SamplesPage';
import { SampleRegisterPage } from './pages/SampleRegisterPage';
import { SampleCodePage, SampleDetailPage } from './pages/SampleDetailPage';
import { EquipmentPage } from './pages/EquipmentPage';
import { EquipmentCodePage, EquipmentDetailPage } from './pages/EquipmentDetailPage';
import { EquipmentImportPage } from './pages/EquipmentImportPage';
import { CalibrationPage } from './pages/CalibrationPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { TestMasterPage } from './pages/TestMasterPage';
import { TemplateDetailPage } from './pages/TemplateDetailPage';
import { TemplateFormPage } from './pages/TemplateFormPage';
import { MastersPage } from './pages/MastersPage';
import { ProductImportPage } from './pages/ProductImportPage';
import { StandardImportPage } from './pages/StandardImportPage';
import { TestJobsPage } from './pages/TestJobsPage';
import { TestJobDetailPage } from './pages/TestJobDetailPage';
import { SchedulePage } from './pages/SchedulePage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditPage } from './pages/AuditPage';
import { MyWorkPage } from './pages/MyWorkPage';
import { SettingsPage } from './pages/SettingsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { IssuedReportsPage } from './pages/IssuedReportsPage';
import { ReportDetailPage } from './pages/ReportDetailPage';
import { ChangePasswordPage, ForgotPasswordPage, LoginPage, ResetPasswordPage } from './pages/AuthPages';
import { HomePage } from './pages/HomePage';
import { UsersPage } from './pages/UsersPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { RolesPage } from './pages/RolesPage';

/** UI guard only; the API enforces every permission independently. */
function Guard({ permission, children }: { permission: string | string[]; children: ReactNode }) {
  const { can, t } = useAuth();
  return [permission].flat().some(can) ? <>{children}</> : <div className="card p-6">{t('notAllowed')}</div>;
}

export function App() {
  const { user, ready, t } = useAuth();
  if (!ready) return <div className="p-8 text-center text-slate-500">{t('loading')}</div>;

  return (
    <Routes>
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      {!user ? (
        <>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          {/* No redirect: a scanned sample link opens after sign-in. */}
          <Route path="*" element={<LoginPage />} />
        </>
      ) : user.mustChangePassword ? (
        <Route path="*" element={<ChangePasswordPage />} />
      ) : (
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="/requests" element={<Guard permission={REQUEST_VIEW}><RequestsPage /></Guard>} />
          <Route path="/requests/new" element={<Guard permission="requests.create"><RequestFormPage /></Guard>} />
          <Route path="/requests/:id" element={<Guard permission={REQUEST_VIEW}><RequestDetailPage /></Guard>} />
          <Route path="/requests/:id/edit" element={<Guard permission="requests.create"><RequestFormPage /></Guard>} />
          <Route path="/samples" element={<Guard permission="samples.view"><SamplesPage /></Guard>} />
          <Route path="/samples/new" element={<Guard permission="samples.manage"><SampleRegisterPage /></Guard>} />
          <Route path="/samples/code/:code" element={<Guard permission="samples.view"><SampleCodePage /></Guard>} />
          <Route path="/samples/:id" element={<Guard permission="samples.view"><SampleDetailPage /></Guard>} />
          <Route path="/equipment" element={<Guard permission="equipment.view"><EquipmentPage /></Guard>} />
          <Route path="/equipment/import" element={<Guard permission="equipment.import"><EquipmentImportPage /></Guard>} />
          <Route path="/equipment/code/:code" element={<Guard permission="equipment.view"><EquipmentCodePage /></Guard>} />
          <Route path="/equipment/:id" element={<Guard permission="equipment.view"><EquipmentDetailPage /></Guard>} />
          <Route path="/calibration" element={<Guard permission="equipment.view"><CalibrationPage /></Guard>} />
          <Route path="/maintenance" element={<Guard permission="equipment.view"><MaintenancePage /></Guard>} />
          <Route path="/test-master" element={<Guard permission="testmaster.view"><TestMasterPage /></Guard>} />
          <Route path="/test-master/standards/import" element={<Guard permission="testmaster.import"><StandardImportPage /></Guard>} />
          <Route path="/test-master/templates/new" element={<Guard permission="testmaster.manage"><TemplateFormPage /></Guard>} />
          <Route path="/test-master/templates/:id" element={<Guard permission="testmaster.view"><TemplateDetailPage /></Guard>} />
          <Route path="/test-master/templates/:id/edit" element={<Guard permission="testmaster.manage"><TemplateFormPage /></Guard>} />
          <Route path="/test-jobs" element={<Guard permission="jobs.view"><TestJobsPage /></Guard>} />
          <Route path="/test-jobs/:id" element={<Guard permission="jobs.view"><TestJobDetailPage /></Guard>} />
          <Route path="/schedule" element={<Guard permission="jobs.view"><SchedulePage /></Guard>} />
          <Route path="/reports" element={<Guard permission="reports.view"><ReportsPage /></Guard>} />
          <Route path="/analytics" element={<Guard permission="analytics.view"><AnalyticsPage /></Guard>} />
          <Route path="/audit" element={<Guard permission="audit.view"><AuditPage /></Guard>} />
          <Route path="/my-work" element={<MyWorkPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/issued-reports" element={<Guard permission="reports.view_issued"><IssuedReportsPage /></Guard>} />
          <Route path="/reports/:id" element={<Guard permission="reports.view"><ReportDetailPage /></Guard>} />
          <Route path="/masters" element={<Guard permission="masters.view"><MastersPage /></Guard>} />
          <Route path="/masters/import" element={<Guard permission="masters.import"><ProductImportPage /></Guard>} />
          <Route path="/users" element={<Guard permission="users.view"><UsersPage /></Guard>} />
          <Route path="/departments" element={<Guard permission="departments.view"><DepartmentsPage /></Guard>} />
          <Route path="/roles" element={<Guard permission="roles.view"><RolesPage /></Guard>} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
}
