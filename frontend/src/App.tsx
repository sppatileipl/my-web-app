import { lazy, ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Layout, REQUEST_VIEW } from './components/Layout';
import { ChangePasswordPage, ForgotPasswordPage, LoginPage, ResetPasswordPage } from './pages/AuthPages';
import { HomePage } from './pages/HomePage';

// Each page is downloaded the first time it is opened, so the first screen loads faster.
const RequestsPage = lazy(() => import('./pages/RequestsPage').then((m) => ({ default: m.RequestsPage })));
const RequestFormPage = lazy(() => import('./pages/RequestFormPage').then((m) => ({ default: m.RequestFormPage })));
const RequestDetailPage = lazy(() => import('./pages/RequestDetailPage').then((m) => ({ default: m.RequestDetailPage })));
const SamplesPage = lazy(() => import('./pages/SamplesPage').then((m) => ({ default: m.SamplesPage })));
const SampleRegisterPage = lazy(() => import('./pages/SampleRegisterPage').then((m) => ({ default: m.SampleRegisterPage })));
const SampleCodePage = lazy(() => import('./pages/SampleDetailPage').then((m) => ({ default: m.SampleCodePage })));
const SampleDetailPage = lazy(() => import('./pages/SampleDetailPage').then((m) => ({ default: m.SampleDetailPage })));
const EquipmentPage = lazy(() => import('./pages/EquipmentPage').then((m) => ({ default: m.EquipmentPage })));
const EquipmentCodePage = lazy(() => import('./pages/EquipmentDetailPage').then((m) => ({ default: m.EquipmentCodePage })));
const EquipmentDetailPage = lazy(() => import('./pages/EquipmentDetailPage').then((m) => ({ default: m.EquipmentDetailPage })));
const EquipmentImportPage = lazy(() => import('./pages/EquipmentImportPage').then((m) => ({ default: m.EquipmentImportPage })));
const CalibrationPage = lazy(() => import('./pages/CalibrationPage').then((m) => ({ default: m.CalibrationPage })));
const MaintenancePage = lazy(() => import('./pages/MaintenancePage').then((m) => ({ default: m.MaintenancePage })));
const TestMasterPage = lazy(() => import('./pages/TestMasterPage').then((m) => ({ default: m.TestMasterPage })));
const TemplateDetailPage = lazy(() => import('./pages/TemplateDetailPage').then((m) => ({ default: m.TemplateDetailPage })));
const TemplateFormPage = lazy(() => import('./pages/TemplateFormPage').then((m) => ({ default: m.TemplateFormPage })));
const MastersPage = lazy(() => import('./pages/MastersPage').then((m) => ({ default: m.MastersPage })));
const ProductImportPage = lazy(() => import('./pages/ProductImportPage').then((m) => ({ default: m.ProductImportPage })));
const StandardImportPage = lazy(() => import('./pages/StandardImportPage').then((m) => ({ default: m.StandardImportPage })));
const TestJobsPage = lazy(() => import('./pages/TestJobsPage').then((m) => ({ default: m.TestJobsPage })));
const TestJobDetailPage = lazy(() => import('./pages/TestJobDetailPage').then((m) => ({ default: m.TestJobDetailPage })));
const SchedulePage = lazy(() => import('./pages/SchedulePage').then((m) => ({ default: m.SchedulePage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const AuditPage = lazy(() => import('./pages/AuditPage').then((m) => ({ default: m.AuditPage })));
const MyWorkPage = lazy(() => import('./pages/MyWorkPage').then((m) => ({ default: m.MyWorkPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const IssuedReportsPage = lazy(() => import('./pages/IssuedReportsPage').then((m) => ({ default: m.IssuedReportsPage })));
const ReportDetailPage = lazy(() => import('./pages/ReportDetailPage').then((m) => ({ default: m.ReportDetailPage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const DepartmentsPage = lazy(() => import('./pages/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage })));
const RolesPage = lazy(() => import('./pages/RolesPage').then((m) => ({ default: m.RolesPage })));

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
