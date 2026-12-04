import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileDown, Plus, RefreshCw, Search, Settings2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { canCreateRecords } from '../lib/permissions.js';
import { useOffline } from '../lib/OfflineContext.jsx';
import { getOfflineRecords, saveOfflineRecords } from '../lib/offlineStore.js';
import { ErrorState, LoadingScreen, PageTitle, EmptyState } from '../components/Feedback.jsx';
import RecordFilters, { applyRecordFilters, useRecordFilters } from '../components/RecordFilters.jsx';
import RecordRow from '../components/RecordRow.jsx';
import { api, apiDownload } from '../services/api.js';

export default function RecordsPage() {
  const { profile } = useAuth();
  const { isOnline, pendingCount, isSyncing, triggerSync } = useOffline();
  const [records, setRecords] = useState([]);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useRecordFilters();
  const [params, setParams] = useSearchParams();
  const tipo = params.get('tipo'); // practica | teorica
  const estado = params.get('estado'); // open | closed
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isFromCache, setIsFromCache] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [templateMessage, setTemplateMessage] = useState('');

  const downloadBlankTemplate = async () => {
    setDownloadingTemplate(true);
    setTemplateMessage('');
    try {
      const { filename } = await apiDownload('/records/plantilla/export', {
        defaultFilename: 'ASAA_Plantilla_En_Blanco_Terreno.pdf',
      });
      setTemplateMessage(`Plantilla oficial descargada (${filename}). Ideal para imprimir antes de salir a terreno.`);
      setTimeout(() => setTemplateMessage(''), 6000);
    } catch (err) {
      if (!navigator.onLine) {
        alert('Estás sin conexión a internet. Para descargar la plantilla oficial en PDF debes conectarte previamente a la red.');
      } else {
        alert(err.message || 'Error al descargar la plantilla.');
      }
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setIsFromCache(false);

    try {
      const res = await api('/records');
      setRecords(res.records || []);
      if (profile?.uid) {
        await saveOfflineRecords(profile.uid, res.records || []);
      }
    } catch (e) {
      if (e.code === 'network_offline' || !navigator.onLine) {
        const cached = await getOfflineRecords(profile?.uid);
        if (cached && cached.length) {
          setRecords(cached);
          setIsFromCache(true);
          return;
        }
      }
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [profile?.uid]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(
    () =>
      applyRecordFilters(records, filters).filter(
        r =>
          `${r.code || ''} ${r.activity || ''} ${r.section || ''} ${r.place || ''}`
            .toLowerCase()
            .includes(query.toLowerCase()) &&
          (!tipo || r.type === (tipo === 'practica' ? 'Práctica' : 'Teórica')) &&
          (!estado || r.status === estado)
      ),
    [records, filters, query, tipo, estado]
  );

  if (loading) return <LoadingScreen />;
  if (error && !records.length) return <ErrorState error={error} onRetry={load} />;

  return (
    <>
      <PageTitle
        eyebrow="REGISTROS"
        title="Fichas ASAA"
        subtitle={
          isFromCache
            ? 'Visualizando registros guardados en la memoria cifrada local (Modo taller).'
            : 'Consulta las actividades y sus registros de seguridad.'
        }
        action={
          <div className="title-actions">
            <button
              className="button secondary"
              onClick={downloadBlankTemplate}
              disabled={downloadingTemplate}
              title="Descarga la plantilla en blanco oficial en PDF con casillas de verificación y nómina de asistencia para llenar en terreno sin cobertura de red"
            >
              <FileDown size={16} />
              {downloadingTemplate ? 'Generando PDF…' : 'Descargar plantilla PDF (Terreno)'}
            </button>
            {pendingCount > 0 && isOnline && (
              <button
                className="button secondary"
                onClick={async () => {
                  await triggerSync();
                  await load();
                }}
                disabled={isSyncing}
              >
                <RefreshCw size={16} className={isSyncing ? 'spinning' : ''} />
                {isSyncing ? 'Sincronizando…' : `Sincronizar (${pendingCount})`}
              </button>
            )}
            {canCreateRecords(profile) && (
              <Link className="button primary" to="/registros/nuevo">
                <Plus size={18} /> Nueva ficha
              </Link>
            )}
          </div>
        }
      />

      {templateMessage && (
        <div className="form-success" style={{ marginBottom: '16px' }}>
          {templateMessage}
        </div>
      )}

      {(tipo || estado) && (
        <div className="filter-chip-row">
          <span className="filter-chip">
            {[tipo && (tipo === 'practica' ? 'Prácticas' : 'Teóricas'), estado && (estado === 'open' ? 'En curso' : 'Cerradas')].filter(Boolean).join(' · ')}
          </span>
          <button type="button" className="button small secondary" onClick={() => setParams({})}>
            Quitar filtro
          </button>
        </div>
      )}
      <div className="filter-bar">
        <div className="search-box">
          <Search size={18} />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Buscar actividad, código, sección o taller"
          />
        </div>
        <button className="button secondary filter-button" onClick={() => setQuery('')}>
          <Settings2 size={16} /> Limpiar
        </button>
      </div>

      <RecordFilters records={records} value={filters} onChange={setFilters} />

      <div className="table-card">
        <div className="record-list">
          {filtered.map(record => (
            <RecordRow key={record.id} record={record} />
          ))}
          {!filtered.length && (
            <EmptyState
              title="No encontramos fichas"
              text={
                isFromCache
                  ? 'No hay fichas almacenadas en caché local para este usuario.'
                  : 'Prueba otra búsqueda o crea un nuevo registro.'
              }
            />
          )}
        </div>
      </div>
      <div className="list-foot">
        {filtered.length} {filtered.length === 1 ? 'registro' : 'registros'}
        {isFromCache ? ' (Modo local)' : ''}
      </div>
    </>
  );
}
