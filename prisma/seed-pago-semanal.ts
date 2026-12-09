// Carga inicial del pago semanal de Heather Morales (₡56.000 por semana):
// las semanas trabajadas quedan PENDIENTES de pago y las no trabajadas
// quedan como NO_TRABAJO. Desde ahí, cada semana terminada se agrega sola.
// Es idempotente: se puede correr varias veces sin duplicar semanas.
//
// Uso:  npx ts-node prisma/seed-pago-semanal.ts

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const MONTO_SEMANAL = 56000;
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

// [inicio, fin, estado]
const SEMANAS: [string, string, 'PENDIENTE' | 'NO_TRABAJO'][] = [
    ['2026-10-05', '2026-10-09', 'PENDIENTE'],
    ['2026-10-12', '2026-10-16', 'PENDIENTE'],
    ['2026-10-19', '2026-10-23', 'PENDIENTE'],
    ['2026-10-26', '2026-10-30', 'NO_TRABAJO'],
    ['2026-11-02', '2026-11-06', 'NO_TRABAJO'],
    ['2026-11-09', '2026-11-13', 'NO_TRABAJO'],
    ['2026-11-16', '2026-11-21', 'PENDIENTE'],
    ['2026-11-23', '2026-11-28', 'PENDIENTE'],
    ['2026-11-30', '2026-12-04', 'PENDIENTE'],
];

async function main() {
    const usuarios = await (prisma as any).user.findMany({
        where: { nombre: { contains: 'Heather', mode: 'insensitive' } },
        select: { id: true, nombre: true },
    });
    if (usuarios.length !== 1) {
        console.error(`Se esperaba 1 usuario con "Heather" en el nombre y se encontraron ${usuarios.length}:`, usuarios);
        process.exit(1);
    }
    const u = usuarios[0];

    await (prisma as any).pagoSemanalConfig.upsert({
        where: { userId: u.id },
        update: { montoSemanal: MONTO_SEMANAL, activo: true },
        create: { userId: u.id, montoSemanal: MONTO_SEMANAL, desde: d('2026-12-07') },
    });

    await (prisma as any).pagoSemanal.createMany({
        data: SEMANAS.map(([ini, fin, estado]) => ({
            userId: u.id, semanaInicio: d(ini), semanaFin: d(fin), monto: MONTO_SEMANAL, estado,
        })),
        skipDuplicates: true,
    });

    console.log(`Listo: pago semanal de ${u.nombre} cargado (${SEMANAS.length} semanas).`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
