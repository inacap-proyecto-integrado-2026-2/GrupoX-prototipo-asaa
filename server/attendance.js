// Atraso: quien es marcado después de la hora de inicio de la charla + tolerancia queda en "Atraso".
export const LATE_TOLERANCE_MINUTES = 15;

// Instante (ms) desde el que una marca cuenta como atraso, según fecha y hora de charla de la ficha en hora de Chile.
export function lateAfterMillis(record, timeZone = 'America/Santiago') {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(record.date || ''); const time = /^(\d{1,2}):(\d{2})$/.exec(record.talkStart || '');
  if (!date || !time) return null;
  const wallClock = Date.UTC(+date[1], +date[2] - 1, +date[3], +time[1], +time[2]);
  // Diferencia entre la hora de pared en Chile y UTC en ese momento (considera horario de verano).
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(wallClock)).map(p => [p.type, p.value]));
  const offset = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute) - wallClock;
  return wallClock - offset + LATE_TOLERANCE_MINUTES * 60_000;
}
