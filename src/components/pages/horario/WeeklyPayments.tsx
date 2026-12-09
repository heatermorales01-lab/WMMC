'use client';
import { useEffect, useState } from 'react';
import { Wallet, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { timesheetApi } from '@/lib/api';
import { formatCRC } from '@/types';
import { Spinner, Confirm } from '@/components/ui';

// Las fechas llegan como medianoche UTC; se formatean en UTC para que no
// se corran un día por el huso horario.
function fmt(iso: string) {
    return new Date(iso).toLocaleDateString('es-CR', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

// Pagos semanales de monto fijo: lista de semanas pendientes por persona.
// El administrador marca "Pagada" y la semana sale de la lista (queda en
// el historial). Si nadie tiene pago semanal configurado, no muestra nada.
export default function WeeklyPayments() {
    const [data, setData] = useState<any[] | null>(null);
    const [working, setWorking] = useState(false);
    const [confirmar, setConfirmar] = useState<{ ids: string[]; texto: string; estado: 'PAGADO' | 'NO_TRABAJO' } | null>(null);
    const [verHistorial, setVerHistorial] = useState<string | null>(null);

    const cargar = () => timesheetApi.weeklyPayments().then(setData).catch(() => setData([]));
    useEffect(() => { cargar(); }, []);

    const cambiar = async (ids: string[], estado: 'PAGADO' | 'PENDIENTE' | 'NO_TRABAJO') => {
        setWorking(true);
        try {
            const res = await timesheetApi.setWeeklyPaymentState(ids, estado);
            toast.success(res.message);
            await cargar();
        } catch (err: any) {
            toast.error(err.response?.data?.error || 'No se pudo actualizar');
        } finally {
            setWorking(false);
            setConfirmar(null);
        }
    };

    if (!data) return <div className="flex justify-center py-6"><Spinner /></div>;
    if (data.length === 0) return null;

    return (
        <>
            {data.map((p) => {
                const pendientes = p.semanas.filter((s: any) => s.estado === 'PENDIENTE');
                return (
                    <div key={p.userId} className="card">
                        <div className="card-header">
                            <div>
                                <h3 className="font-display font-bold text-slate-900 flex items-center gap-2">
                                    <Wallet size={16} className="text-wood-600" /> Pago semanal — {p.nombre}
                                </h3>
                                <p className="text-xs text-slate-500">{formatCRC(p.montoSemanal)} por semana</p>
                            </div>
                            <div className="text-right">
                                <p className="text-xs text-slate-500">Pendiente de pago</p>
                                <p className="font-bold text-lg text-amber-600">{formatCRC(p.totalPendiente)}</p>
                            </div>
                        </div>
                        <div className="card-body space-y-2">
                            {p.semanas.length === 0 && (
                                <p className="text-sm text-green-700 flex items-center gap-1"><CheckCircle2 size={15} /> Todo al día, no hay semanas pendientes.</p>
                            )}
                            {p.semanas.map((s: any) => (
                                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                                    <div>
                                        <p className="text-sm font-semibold text-slate-800">{fmt(s.semanaInicio)} — {fmt(s.semanaFin)}</p>
                                        {s.estado === 'NO_TRABAJO'
                                            ? <p className="text-xs text-slate-400">No trabajó</p>
                                            : <p className="text-xs text-amber-600">Pendiente de pago · {formatCRC(s.monto)}</p>}
                                    </div>
                                    {s.estado === 'PENDIENTE' && (
                                        <div className="flex gap-2">
                                            <button className="btn-ghost btn-sm" disabled={working}
                                                onClick={() => setConfirmar({ ids: [s.id], estado: 'NO_TRABAJO', texto: `¿Marcar la semana del ${fmt(s.semanaInicio)} al ${fmt(s.semanaFin)} como "No trabajó"? No se contará como pendiente de pago.` })}>
                                                No trabajó
                                            </button>
                                            <button className="btn-secondary btn-sm" disabled={working}
                                                onClick={() => setConfirmar({ ids: [s.id], estado: 'PAGADO', texto: `¿Marcar como pagada la semana del ${fmt(s.semanaInicio)} al ${fmt(s.semanaFin)} (${formatCRC(s.monto)})?` })}>
                                                Marcar pagada
                                            </button>
                                        </div>
                                    )}
                                    {s.estado === 'NO_TRABAJO' && (
                                        <button className="text-xs text-slate-400 underline" disabled={working} onClick={() => cambiar([s.id], 'PENDIENTE')}>
                                            Deshacer
                                        </button>
                                    )}
                                </div>
                            ))}
                            {pendientes.length > 1 && (
                                <button className="btn-primary btn-sm w-full justify-center" disabled={working}
                                    onClick={() => setConfirmar({ ids: pendientes.map((s: any) => s.id), estado: 'PAGADO', texto: `¿Marcar como pagadas las ${pendientes.length} semanas pendientes (${formatCRC(p.totalPendiente)})?` })}>
                                    Marcar todas como pagadas ({formatCRC(p.totalPendiente)})
                                </button>
                            )}
                            {p.pagadas.length > 0 && (
                                <div className="pt-2">
                                    <button className="text-xs text-slate-500 underline" onClick={() => setVerHistorial(verHistorial === p.userId ? null : p.userId)}>
                                        {verHistorial === p.userId ? 'Ocultar' : 'Ver'} semanas pagadas ({p.pagadas.length})
                                    </button>
                                    {verHistorial === p.userId && (
                                        <div className="mt-2 space-y-1">
                                            {p.pagadas.map((s: any) => (
                                                <div key={s.id} className="flex items-center justify-between text-xs text-slate-500 px-1">
                                                    <span>{fmt(s.semanaInicio)} — {fmt(s.semanaFin)} · {formatCRC(s.monto)} · pagada {s.pagadoEn ? fmt(s.pagadoEn) : ''}</span>
                                                    <button className="text-slate-400 underline" disabled={working} onClick={() => cambiar([s.id], 'PENDIENTE')}>Deshacer</button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}

            {confirmar && (
                <Confirm message={confirmar.texto} onConfirm={() => cambiar(confirmar.ids, confirmar.estado)} onCancel={() => setConfirmar(null)} loading={working} />
            )}
        </>
    );
}
