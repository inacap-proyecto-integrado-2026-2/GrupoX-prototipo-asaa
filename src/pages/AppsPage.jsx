import { useEffect, useState } from 'react';
import { ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import { api } from '../services/api.js';

// Aplicaciones y módulos registrados: son las filas de la matriz de permisos de cada perfil.
export default function AppsPage() {
  const [apps, setApps] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); api('/users?resource=perfiles').then(r => setApps(r.apps)).catch(e => setError(e.message)); };
  useEffect(load, []);
  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!apps) return <LoadingScreen />;
  return <>
    <PageTitle eyebrow="SISTEMA" title="Aplicaciones del sistema" subtitle="Pantallas y módulos registrados. Los permisos de cada perfil se asignan en Perfiles y accesos." />
    <section className="table-card">
      <div className="user-table-head"><strong>Aplicaciones</strong><span>{apps.length} registradas</span></div>
      <div className="master-scroll">
        <table className="master-table">
          <thead><tr><th>Código</th><th>Nombre</th><th>Descripción</th></tr></thead>
          <tbody>{apps.map(a => <tr key={a.key}><td><code>{a.key}</code></td><td>{a.nombre}</td><td style={{ whiteSpace: 'normal' }}>{a.descripcion}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  </>;
}
