const { prisma } = require('../db/prisma');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { generateAcuerdoPdf } = require('../services/acuerdoDocument.service');

const TEMPLATE_PATH = path.join(__dirname, '../../uploads/templates/acuerdo.pdf');

async function generarCodigo() {
    const ultimo = await prisma.acuerdoConfidencialidad.findFirst({
        orderBy: { createdAt: 'desc' }
    });
    if (!ultimo) return 'CABA-ADM-AC-00001';
    const num = parseInt(ultimo.codigo.split('-').pop()) + 1;
    return `CABA-ADM-AC-${String(num).padStart(5, '0')}`;
}

async function generarAcuerdo(req, res, next) {
    try {
        const { quoteId } = req.params;

        const quote = await prisma.quote.findUnique({
            where: { id: parseInt(quoteId) },
            include: { client: true }
        });
        if (!quote) return res.status(404).json({ message: 'Cotización no encontrada' });

        // Crear o reutilizar acuerdo
        let acuerdo = await prisma.acuerdoConfidencialidad.findFirst({
            where: { quoteId: parseInt(quoteId) }
        });
        if (!acuerdo) {
            const codigo = await generarCodigo();
            acuerdo = await prisma.acuerdoConfidencialidad.create({
                data: {
                    codigo,
                    version: '1.0',
                    clientId: quote.clientId,
                    quoteId: parseInt(quoteId),
                    creadoPor: req.user?.fullName || 'Administrador',
                }
            });
        }

        const fecha = new Date(quote.createdAt).toLocaleDateString('es-EC', {
            day: '2-digit', month: '2-digit', year: 'numeric'
        });

        const pdfBytes = await generateAcuerdoPdf({
            codigo: acuerdo.codigo,
            fechaEmision: fecha,
            usuarioNombre: quote.client.name,
            usuarioCedula: quote.client.cedula,
            laboratorioNombre: acuerdo.creadoPor,
            laboratorioCargo: 'Resp. de Laboratorios CABA',
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="acuerdo-${acuerdo.codigo}.pdf"`);
        res.send(Buffer.from(pdfBytes));

    } catch (e) { next(e); }
}

async function marcarFirmado(req, res, next) {
    try {
        const { clientId } = req.params;
        const client = await prisma.client.update({
            where: { id: clientId },
            data: { acuerdoFirmado: true, fechaAcuerdo: new Date() }
        });
        res.json(client);
    } catch (e) { next(e); }
}

async function getAcuerdosByCliente(req, res, next) {
    try {
        const acuerdos = await prisma.acuerdoConfidencialidad.findMany({
            where: { clientId: req.params.clientId },
            orderBy: { createdAt: 'desc' }
        });
        res.json(acuerdos);
    } catch (e) { next(e); }
}

async function subirArchivoFirmado(req, res, next) {
    try {
        const { acuerdoId } = req.params;
        if (!req.file) return res.status(400).json({ message: 'No se subió archivo' });
        const archivoUrl = `/uploads/acuerdos/${req.file.filename}`;
        const acuerdo = await prisma.acuerdoConfidencialidad.update({
            where: { id: acuerdoId },
            data: { archivoUrl }
        });
        res.json(acuerdo);
    } catch (e) { next(e); }
}

async function subirTemplate(req, res, next) {
    try {
        if (!req.file) return res.status(400).json({ message: 'No se subió archivo' });
        const destPath = TEMPLATE_PATH;
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.renameSync(req.file.path, destPath);
        res.json({ message: 'Template actualizado correctamente' });
    } catch (e) { next(e); }
}

module.exports = { generarAcuerdo, marcarFirmado, getAcuerdosByCliente, subirArchivoFirmado, subirTemplate };
