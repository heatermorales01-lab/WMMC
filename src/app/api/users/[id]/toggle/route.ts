import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAdmin } from '@/lib/auth';
import { handleError, AppError } from '@/lib/errors';

// PATCH — activa o desactiva un usuario (la pantalla de Usuarios llama a
// /users/:id/toggle). Un usuario desactivado conserva todo su historial
// pero ya no puede iniciar sesión ni aparece como activo.
export const PATCH = withAdmin(async (_req, { params }, user) => {
    try {
        const found = await prisma.user.findUnique({ where: { id: params.id } });
        if (!found) throw new AppError('Usuario no encontrado', 404);
        if (user.userId === params.id && found.activo) {
            throw new AppError('No podés desactivar tu propio usuario', 400);
        }
        const updated = await prisma.user.update({
            where: { id: params.id },
            data: { activo: !found.activo },
            select: { id: true, nombre: true, correo: true, activo: true, role: true, createdAt: true },
        });
        return NextResponse.json({ ok: true, data: updated });
    } catch (e) { return handleError(e); }
});
