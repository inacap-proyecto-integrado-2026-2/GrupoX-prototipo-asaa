import { assertRecordAccess, requirePermission, requireUser, validId } from '../../../server/auth.js';
import { audit } from '../../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../../server/firebaseAdmin.js';
import { generateAccidentPdf, generateRecordPdf } from '../../../server/pdfGenerator.js';
import { formatCleanCode } from '../../../server/recordNumbers.js';

export default async function handler(req, res) {
  setNoStore(res);
  if (req.method !== 'GET' && req.method !== 'POST') {
    return methodNotAllowed(res, ['GET', 'POST']);
  }
  try {
    const user = await requireUser(req);
    const { recordId } = req.query;

    // Fast-path: Download blank institutional template for field / offline activities
    if (recordId === 'plantilla' || recordId === 'template') {
      const pdfBuffer = await generateRecordPdf({ isTemplate: true });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="ASAA_Plantilla_En_Blanco_Terreno.pdf"');
      res.setHeader('Content-Length', pdfBuffer.length);
      return res.status(200).send(pdfBuffer);
    }

    const { ref, record } = await assertRecordAccess(user, recordId);
    const cleanCode = formatCleanCode(record.code, record.numeroSeq || record.numero) || record.numero || `ficha-${ref.id}`;
    const { accidentId } = req.query;

    // Exportación independiente de un informe de accidente asociado a la ficha (?accidentId=...)
    if (accidentId !== undefined) {
      requirePermission(user, 'accidentes', 'consultar');
      if (!validId(accidentId)) throw httpError(404, 'No se encontró el informe de accidente.');
      const accSnap = await user.db.collection('accidentes').doc(accidentId).get();
      if (!accSnap.exists || accSnap.data().recordId !== ref.id) {
        throw httpError(404, 'No se encontró el informe de accidente.');
      }
      const accident = { id: accSnap.id, ...accSnap.data() };
      const pdfBuffer = await generateAccidentPdf({ id: ref.id, ...record, code: cleanCode }, accident);
      await audit(user.db, user.FieldValue, {
        actor: user,
        action: 'accident.export',
        recordId: ref.id,
        context: { accidentId: accSnap.id, code: cleanCode, format: 'pdf', sizeBytes: pdfBuffer.length },
      });
      const safeAccName = `Informe_Accidente_${(record.numero || cleanCode).replace(/[^A-Za-z0-9_.-]/g, '_')}_${String(accident.fechaHora || '').slice(0, 10)}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeAccName}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      return res.status(200).send(pdfBuffer);
    }

    // Generate real server-side PDF document (sin incrustar los informes de accidente completos)
    const accidentCountSnap = await user.db.collection('accidentes').where('recordId', '==', ref.id).count().get();
    const accidentesCount = accidentCountSnap.data().count || 0;
    const pdfBuffer = await generateRecordPdf({ id: ref.id, ...record, code: cleanCode, accidentesCount });

    // Update archival metadata in Firestore
    await ref.update({
      lastExportedAt: user.FieldValue.serverTimestamp(),
      exportCount: user.FieldValue.increment(1),
    }).catch(err => console.warn('No se pudo actualizar metadata de exportación', err?.message));

    // Immutable audit log entry
    await audit(user.db, user.FieldValue, {
      actor: user,
      action: 'record.export',
      recordId: ref.id,
      context: {
        code: cleanCode,
        numero: record.numero || '',
        format: 'pdf',
        sizeBytes: pdfBuffer.length,
      },
    });

    const safeCode = `ASAA-${record.numero || cleanCode}`.replace(/[^A-Za-z0-9_.-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeCode}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    return publicError(res, error);
  }
}
