import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { getOfflineQueue, getOfflineConflicts, clearOfflineConflicts } from './offlineStore.js';
import { syncOfflineQueue } from './syncEngine.js';

const OfflineContext = createContext(null);

export function OfflineProvider({ children }) {
  const { profile } = useAuth();
  const userId = profile?.uid;

  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [conflicts, setConflicts] = useState([]);
  const [lastSyncResult, setLastSyncResult] = useState(null);

  const refreshStatus = useCallback(async () => {
    if (!userId) {
      setPendingCount(0);
      setConflicts([]);
      return;
    }
    const [queue, conflictList] = await Promise.all([
      getOfflineQueue(userId),
      getOfflineConflicts(userId),
    ]);
    setPendingCount(queue.length);
    setConflicts(conflictList);
  }, [userId]);

  const syncingRef = useRef(false);
  // Se consulta navigator.onLine (no el estado): al llegar el evento "online" el estado aún dice sin conexión.
  const triggerSync = useCallback(async () => {
    if (!userId || syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    setIsSyncing(true);
    try {
      const result = await syncOfflineQueue(userId);
      setLastSyncResult(result);
      await refreshStatus();
    } catch (err) {
      console.warn('Error durante sincronización offline:', err);
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [userId, refreshStatus]);

  // Network event listeners
  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
      // Auto-sync when network returns!
      triggerSync();
    }
    function handleOffline() {
      setIsOnline(false);
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [triggerSync]);

  // Initial load and periodic check
  // Al abrir la app (o cambiar de usuario) se revisa la cola y se sincroniza lo pendiente si hay conexión.
  useEffect(() => {
    refreshStatus().then(() => triggerSync()).catch(() => {});
  }, [refreshStatus, triggerSync]);

  const dismissConflicts = useCallback(() => {
    if (userId) clearOfflineConflicts(userId);
    setConflicts([]);
  }, [userId]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        pendingCount,
        isSyncing,
        conflicts,
        lastSyncResult,
        triggerSync,
        refreshStatus,
        dismissConflicts,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const context = useContext(OfflineContext);
  if (!context) {
    throw new Error('useOffline debe usarse dentro de un OfflineProvider');
  }
  return context;
}
