import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAdmin } from '@/lib/auth';
import { handleError, AppError } from '@/lib/errors';

const DIA = 86400000;

// Fecha de hoy en Costa Rica (UTC-6) como medianoche UTC, para comparar
// con columnas @db.Date sin que el huso horario del servidor la corra.
function hoyCR(): Date {
    const d = new Date(Date.now() - 6 * 3600 * 1000);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// Agrega como PENDIENTE las semanas (lunes a viernes) ya terminadas que
// todavía no existen para cada persona con pago semanal activo.
async function generarSemanasPendientes() {
    const configs = await (prisma as any).pagoSemanalConfig.findMany({ where: { activo: true } });
    const hoy = hoyCR().getTime();

    for (const c of configs) {
        const ultima = await (prisma as any).pagoSemanal.findFirst({
            where: { userId: c.userId },
            orderBy: { semanaInicio: 'desc' },
        });
        let inicio = ultima ? new Date(ultima.semanaInicio).getTime() + 7 * DIA : new Date(c.desde).getTime();
        const nuevas: any[] = [];
        while (inicio + 4 * DIA <= hoy) {
            nuevas.push({
                userId: c.userId,
                semanaInicio: new Date(inicio),
                semanaFin: new Date(inicio + 4 * DIA),
                monto: c.montoSemanal,
                estado: 'PENDIENTE',
            });
            inicio += 7 * DIA;
        }
        if (nuevas.length) await (prisma as any).pagoSemanal.createMany({ data: nuevas, skipDuplicates: true });
    }
}

// GET — por cada persona con pago semanal: sus semanas (pendientes, no
// trabajadas y pagadas) y el total pendiente.
export const GET = withAdmin(async () => {
    try {
        await generarSemanasPendientes();

        const configs = await (prisma as any).pagoSemanalConfig.findMany({
            where: { activo: true },
            include: { user: { select: { id: true, nombre: true } } },
        });

        const data = [];
        for (const c of configs) {
            const semanas = await (prisma as any).pagoSemanal.findMany({
                where: { userId: c.userId },
                orderBy: { semanaInicio: 'asc' },
            });
            const mapa = (s: any) => ({
                id: s.id,
                semanaInicio: s.semanaInicio,
                semanaFin: s.semanaFin,
                monto: Number(s.monto),
                estado: s.estado,
                pagadoEn: s.pagadoEn,
            });
            const pendientes = semanas.filter((s: any) => s.estado === 'PENDIENTE');
            data.push({
                userId: c.userId,
                nombre: c.user.nombre,
                montoSemanal: Number(c.montoSemanal),
                totalPendiente: pendientes.reduce((a: number, s: any) => a + Number(s.monto), 0),
                // Las pagadas no se muestran en la lista principal, solo en el historial.
                semanas: semanas.filter((s: any) => s.estado !== 'PAGADO').map(mapa),
                pagadas: semanas.filter((s: any) => s.estado === 'PAGADO').map(mapa).reverse(),
            });
        }

        return NextResponse.json({ ok: true, data });
    } catch (e) { return handleError(e); }
});

// POST — cambia el estado de semanas:
//  - PAGADO:      PENDIENTE → PAGADO (el jefe pagó)
//  - NO_TRABAJO:  PENDIENTE → NO_TRABAJO (no trabajó esa semana, no se paga)
//  - PENDIENTE:   PAGADO o NO_TRABAJO → PENDIENTE (deshacer un error)
export const POST = withAdmin(async (req, _ctx, user) => {
    try {
        const { ids, estado } = await req.json();
        if (!Array.isArray(ids) || ids.length === 0) throw new AppError('Selecciona al menos una semana', 400);
        if (!['PAGADO', 'PENDIENTE', 'NO_TRABAJO'].includes(estado)) throw new AppError('Estado inválido', 400);

        const origen = estado === 'PENDIENTE' ? { in: ['PAGADO', 'NO_TRABAJO'] } : 'PENDIENTE';
        const data =
            estado === 'PAGADO'
                ? { estado: 'PAGADO', pagadoEn: new Date(), pagadoPor: user.userId }
                : { estado, pagadoEn: null, pagadoPor: null };

        const res = await (prisma as any).pagoSemanal.updateMany({
            where: { id: { in: ids }, estado: origen },
            data,
        });

        const mensajes: Record<string, string> = {
            PAGADO: `${res.count} semana(s) marcadas como pagadas`,
            NO_TRABAJO: `${res.count} semana(s) marcadas como "No trabajó"`,
            PENDIENTE: `${res.count} semana(s) devueltas a pendiente`,
        };
        return NextResponse.json({ ok: true, message: mensajes[estado] });
    } catch (e) { return handleError(e); }
});
