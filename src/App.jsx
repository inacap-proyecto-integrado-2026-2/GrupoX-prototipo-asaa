import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider.jsx';
import { can } from './lib/permissions.js';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import RequireRecordCreator from './components/RequireRecordCreator.jsx';
import AppLayout from './components/AppLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import RecordsPage from './pages/RecordsPage.jsx';
import RecordFormPage from './pages/RecordFormPage.jsx';
import RecordDetailPage from './pages/RecordDetailPage.jsx';
import AccidentFormPage from './pages/AccidentFormPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import AttendancePage from './pages/AttendancePage.jsx';
import AttendanceDetailPage from './pages/AttendanceDetailPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import AuditPage from './pages/AuditPage.jsx';
import ImportPage from './pages/ImportPage.jsx';
import MantenedoresPage from './pages/MantenedoresPage.jsx';
import ProfilesPage from './pages/ProfilesPage.jsx';
import ScanAttendancePage from './pages/ScanAttendancePage.jsx';
import { ErrorState, LoadingScreen } from './components/Feedback.jsx';

export default function App() {
  const { user, profile, loading, profileError, retryProfile, logout } = useAuth();
  if (loading) return <LoadingScreen label="Verificando sesión…" />;
  if (user && !profile && profileError) return <main className="account-blocked"><h1>No se pudo completar el acceso</h1><ErrorState error={profileError} onRetry={retryProfile}/><button className="button secondary" onClick={logout}>Volver al inicio de sesión</button></main>;
  // Cada pantalla exige su permiso; sin él se vuelve al inicio (la API valida lo mismo en el servidor).
  const guard = (app, element) => can(profile, app) ? element : <Navigate to="/" replace />;
  return <Routes>
    <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
    <Route element={<ProtectedRoute />}>
      <Route element={<AppLayout />}>
        <Route index element={guard('resumen', <DashboardPage />)} />
        <Route path="/registros" element={guard('fichas', <RecordsPage />)} />
        <Route path="/registros/nuevo" element={<RequireRecordCreator><RecordFormPage /></RequireRecordCreator>} />
        <Route path="/registros/:recordId/editar" element={<RecordFormPage />} />
        <Route path="/registros/:recordId" element={<RecordDetailPage />} />
        <Route path="/registros/:recordId/asistencia" element={can(profile, 'fichas', 'modificar') ? <ScanAttendancePage /> : <Navigate to="/registros" replace />} />
        <Route path="/registros/:recordId/accidente" element={can(profile, 'accidentes', 'ingresar') ? <AccidentFormPage /> : <Navigate to="/registros" replace />} />
        <Route path="/registros/:recordId/qr" element={<Navigate to="/registros" replace />} />
        <Route path="/asistencia" element={guard('asistencia', <AttendancePage />)} />
        <Route path="/asistencia/:recordId" element={guard('asistencia', <AttendanceDetailPage />)} />
        <Route path="/usuarios" element={<Navigate to="/sistema/usuarios" replace />} />
        <Route path="/sistema/usuarios" element={guard('sistema_usuarios', <UsersPage />)} />
        <Route path="/sistema/perfiles" element={guard('sistema_perfiles', <ProfilesPage />)} />
        <Route path="/sistema/aplicaciones" element={<Navigate to="/sistema/perfiles" replace />} />
        <Route path="/importacion" element={guard('importacion', <ImportPage />)} />
        <Route path="/mantenedores" element={guard('mantenedores', <MantenedoresPage />)} />
        <Route path="/reportes" element={guard('reportes', <ReportsPage />)} />
        <Route path="/auditoria" element={guard('auditoria', <AuditPage />)} />
      </Route>
    </Route>
    <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
  </Routes>;
}
