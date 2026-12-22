import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CotizacionTipo,
  EstadoAdelantoEmpleado,
  EstadoLiquidacion,
  EstadoMovimiento,
  EstadoPrestamoEmpleado,
  Moneda,
  OrigenMovimiento,
  Prisma,
  TipoConceptoLiquidacion,
  TipoMovimiento,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { arsAUsd, hoyContableDate, usdAArs } from '@cardi/shared';
import { assertTransition } from '../../common/state-machines';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service';
import type {
  ConceptoInput,
  CreateLiquidacionDto,
  FiltrosLiquidacionDto,
  PagarLiquidacionDto,
  UpdateLiquidacionDto,
  UpsertItemDto,
} from './dto/liquidaciones.dto';

/**
 * Signo lógico de cada tipo de concepto en el total del recibo.
 * - Positivo: suma al subtotal.
 * - Negativo: resta.
 * - Cero: informativo (NOTA_SALDO), no se cuenta.
 */
/** Pago cuyo egreso sigue vigente en Billetera (no anulado ni en papelera). */
const PAGO_VIGENTE: Prisma.LiquidacionPagoWhereInput = {
  OR: [
    { movimientoId: null },
    { movimiento: { deletedAt: null, estado: EstadoMovimiento.CONFIRMADO } },
  ],
};

const SIGNO_POR_TIPO: Record<TipoConceptoLiquidacion, 1 | -1 | 0> = {
  JORNAL: 1,
  JORNAL_ESPECIAL: 1,
  HORAS_EXTRA: 1,
  VIATICO: 1,
  BONO: 1, // bonos/extras (ej: aguinaldo, bono navideño) — reunión Dani 2/12
  BOLETO: 1, // boletos de transporte (cant × valor) — reunión Dani 3/12
  VACACIONES: 1,
  CERTIFICACION: 1,
  SUELDO: 1,
  PRESTAMO_ENTREGADO: 1, // suma al total que se entrega (nace el préstamo)
  PRESTAMO_APLICACION: -1, // descuento del total (reduce saldo de préstamo existente)
  DEDUCCION: -1,
  VALE: -1,
  NOTA_SALDO: 0,
};

@Injectable()
export class LiquidacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditoriaService,
    private readonly cotizaciones: CotizacionesService,
  ) {}

  /**
   * Adelantos pendientes de un empleado hasta una fecha dada (típicamente la
   * semanaFin de la liquidación que se está armando). El wizard del frontend
   * los pre-carga como conceptos `pagadoFuera=true` al abrir el recibo de ese
   * empleado — así quedan documentados sin volver a cobrarlos.
   */
  adelantosPendientesDe(beneficiarioId: string, hasta?: Date) {
    return this.prisma.adelantoEmpleado.findMany({
      where: {
        beneficiarioId,
        estado: EstadoAdelantoEmpleado.PENDIENTE,
        ...(hasta ? { fecha: { lte: hasta } } : {}),
      },
      include: {
        obra: { select: { id: true, nombre: true } },
        movimiento: {
          select: {
            id: true,
            fecha: true,
            caja: { select: { id: true, nombre: true } },
          },
        },
      },
      orderBy: { fecha: 'asc' },
    });
  }

  findAll(filtros: FiltrosLiquidacionDto) {
    const where: Prisma.LiquidacionSemanalWhereInput = {};
    if (filtros.estado) where.estado = filtros.estado;
    if (filtros.obraId) where.obraId = filtros.obraId;
    if (filtros.beneficiarioId) {
      where.items = { some: { beneficiarioId: filtros.beneficiarioId } };
    }
    if (filtros.desde || filtros.hasta) {
      where.semanaInicio = { gte: filtros.desde, lte: filtros.hasta };
    }
    // Una certificación cuyos pagos están todos en la papelera de Billetera
    // se va con ellos: no se lista (vuelve si se restaura el movimiento).
    where.NOT = {
      AND: [
        { pagos: { some: {} } },
        { pagos: { every: { movimiento: { deletedAt: { not: null } } } } },
      ],
    };
    return this.prisma.liquidacionSemanal.findMany({
      where,
      // C7 (acta 2026-12-10): la última creada arriba. Dentro de la misma
      // semana (ej. varias certs de obras distintas), desempata por recencia.
      orderBy: [{ semanaInicio: 'desc' }, { createdAt: 'desc' }],
      include: {
        obra: { select: { id: true, nombre: true } },
        _count: { select: { items: true, pagos: true } },
      },
    });
  }

  async findOne(id: string) {
    const liq = await this.prisma.liquidacionSemanal.findUnique({
      where: { id },
      include: {
        obra: { select: { id: true, nombre: true, tipo: true } },
        items: {
          include: {
            beneficiario: { select: { id: true, nombre: true, tipo: true } },
            conceptos: {
              include: {
                obra: { select: { id: true, nombre: true } },
                prestamo: { select: { id: true, fecha: true, monto: true, saldoPendiente: true } },
                adelanto: {
                  select: {
                    id: true,
                    fecha: true,
                    monto: true,
                    movimientoId: true,
                    movimiento: { select: { id: true, fecha: true, caja: { select: { nombre: true } } } },
                  },
                },
              },
              orderBy: { orden: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        pagos: {
          include: {
            caja: { select: { id: true, nombre: true, moneda: true } },
            movimiento: { select: { id: true, estado: true } },
          },
          orderBy: { fecha: 'desc' },
        },
      },
    });
    if (!liq) throw new NotFoundException('Liquidación no encontrada');
    return liq;
  }

  async create(dto: CreateLiquidacionDto, userId: string) {
    const obra = await this.prisma.obra.findUnique({ where: { id: dto.obraId } });
    if (!obra || !obra.activo) throw new BadRequestException('Obra inválida o inactiva');

    const creada = await this.prisma.liquidacionSemanal.create({
      data: {
        semanaInicio: dto.semanaInicio,
        semanaFin: dto.semanaFin,
        obraId: dto.obraId,
        observaciones: dto.observaciones,
        estado: EstadoLiquidacion.BORRADOR,
        createdById: userId,
        updatedById: userId,
      },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'CREAR',
      entidad: 'LiquidacionSemanal',
      entidadId: creada.id,
      observacion: `Semana ${creada.semanaInicio.toISOString().slice(0, 10)} → ${creada.semanaFin.toISOString().slice(0, 10)} · ${obra.nombre}`,
    });
    return creada;
  }

  /**
   * Edita los datos generales: fechas de la semana, obra y observaciones.
   * La obra solo se puede cambiar si todavía no hay pagos confirmados, porque
   * los egresos ya generados quedaron imputados a la obra original.
   */
  async update(id: string, dto: UpdateLiquidacionDto, userId: string) {
    const liq = await this.prisma.liquidacionSemanal.findUnique({
      where: { id },
      include: {
        obra: { select: { nombre: true } },
        pagos: { select: { movimiento: { select: { estado: true } } } },
      },
    });
    if (!liq) throw new NotFoundException('Liquidación no encontrada');

    const cambiaObra = dto.obraId !== liq.obraId;
    let obraNombre = liq.obra.nombre;
    if (cambiaObra) {
      const tienePagos = liq.pagos.some(
        (p) => !p.movimiento || p.movimiento.estado === EstadoMovimiento.CONFIRMADO,
      );
      if (tienePagos) {
        throw new BadRequestException(
          'No se puede cambiar la obra: la liquidación ya tiene pagos registrados. Anulá los pagos primero.',
        );
      }
      const obra = await this.prisma.obra.findUnique({ where: { id: dto.obraId } });
      if (!obra || !obra.activo) throw new BadRequestException('Obra inválida o inactiva');
      obraNombre = obra.nombre;
    }

    const actualizada = await this.prisma.liquidacionSemanal.update({
      where: { id },
      data: {
        semanaInicio: dto.semanaInicio,
        semanaFin: dto.semanaFin,
        obraId: dto.obraId,
        ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones } : {}),
        updatedById: userId,
      },
    });

    const f = (d: Date) => d.toISOString().slice(0, 10);
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'LiquidacionSemanal',
      entidadId: id,
      antes: {
        semanaInicio: f(liq.semanaInicio),
        semanaFin: f(liq.semanaFin),
        obra: liq.obra.nombre,
        observaciones: liq.observaciones,
      },
      despues: {
        semanaInicio: f(actualizada.semanaInicio),
        semanaFin: f(actualizada.semanaFin),
        obra: obraNombre,
        observaciones: actualizada.observaciones,
      },
      observacion: 'Edición de datos generales',
    });
    return actualizada;
  }

  async upsertItem(liquidacionId: string, dto: UpsertItemDto, userId: string) {
    const liq = await this.prisma.liquidacionSemanal.findUnique({
      where: { id: liquidacionId },
      select: { id: true, estado: true },
    });
    if (!liq) throw new NotFoundException('Liquidación no encontrada');
    // A4 (acta 2026-12-10): se puede editar en cualquier estado — CERRADA
    // quedó obsoleto (reportado por Marcelo).

    // Validación básica de conceptos
    this.validarConceptos(dto.conceptos, dto.beneficiarioId);

    return this.prisma.$transaction(async (tx) => {
      // Si es update, revertir efectos de conceptos previos (aplicaciones y entregas de préstamo)
      if (dto.id) {
        await this.revertirEfectosDeConceptos(tx, dto.id);
      }

      // Crear o actualizar el item (subtotal/aPagar provisorios, se recalculan abajo)
      const itemData: Prisma.LiquidacionItemUncheckedCreateInput = {
        liquidacionId,
        beneficiarioId: dto.beneficiarioId ?? null,
        nombreLibre: dto.nombreLibre.trim(),
        subtotal: new Prisma.Decimal(0),
        aPagar: new Prisma.Decimal(0),
        observaciones: dto.observaciones,
      };

      const item = dto.id
        ? await tx.liquidacionItem.update({ where: { id: dto.id }, data: itemData })
        : await tx.liquidacionItem.create({ data: itemData });

      // Borrar conceptos y aplicaciones viejas (si era update)
      if (dto.id) {
        await tx.liquidacionItemConcepto.deleteMany({ where: { liquidacionItemId: item.id } });
        await tx.prestamoAplicacion.deleteMany({ where: { liquidacionItemId: item.id } });
      }

      // Aplicar cada concepto: validar préstamos, crear nuevos si corresponde, crear el concepto
      let subtotal = new Prisma.Decimal(0);
      let ordenCursor = 0;
      for (const c of dto.conceptos) {
        const signo = SIGNO_POR_TIPO[c.tipo];
        const montoBruto = new Prisma.Decimal(Math.abs(c.monto).toFixed(2));
        // Si el concepto se marca como "pagado por fuera" (viene de un adelanto
        // ya cobrado desde Billetera), NO suma ni resta al "a pagar" — es una
        // línea informativa en el recibo.
        const montoSignado = c.pagadoFuera
          ? new Prisma.Decimal(0)
          : signo === -1
            ? montoBruto.neg()
            : signo === 1
              ? montoBruto
              : new Prisma.Decimal(0);

        let prestamoId = c.prestamoId ?? null;

        if (c.tipo === TipoConceptoLiquidacion.PRESTAMO_APLICACION) {
          if (!prestamoId) throw new BadRequestException('PRESTAMO_APLICACION requiere prestamoId');
          const prestamo = await tx.prestamoEmpleado.findUnique({ where: { id: prestamoId } });
          if (!prestamo) throw new BadRequestException(`Préstamo ${prestamoId} no encontrado`);
          if (prestamo.beneficiarioId !== dto.beneficiarioId) {
            throw new BadRequestException('El préstamo no pertenece al empleado');
          }
          if (prestamo.estado === EstadoPrestamoEmpleado.ANULADO) {
            throw new BadRequestException('No se puede aplicar un préstamo anulado');
          }
          if (new Prisma.Decimal(prestamo.saldoPendiente).lt(montoBruto)) {
            throw new BadRequestException(
              `Monto a aplicar ($${montoBruto.toFixed(2)}) supera el saldo pendiente ($${prestamo.saldoPendiente}) del préstamo`,
            );
          }
          await tx.prestamoAplicacion.create({
            data: { prestamoId, liquidacionItemId: item.id, monto: montoBruto },
          });
          const nuevoSaldo = new Prisma.Decimal(prestamo.saldoPendiente).minus(montoBruto);
          await tx.prestamoEmpleado.update({
            where: { id: prestamoId },
            data: {
              saldoPendiente: nuevoSaldo,
              estado: nuevoSaldo.lte(0)
                ? EstadoPrestamoEmpleado.SALDADO
                : EstadoPrestamoEmpleado.VIGENTE,
              updatedById: userId,
            },
          });
        }

        if (c.tipo === TipoConceptoLiquidacion.PRESTAMO_ENTREGADO) {
          if (!dto.beneficiarioId) {
            throw new BadRequestException('PRESTAMO_ENTREGADO requiere beneficiario');
          }
          const nuevoPrestamo = await tx.prestamoEmpleado.create({
            data: {
              beneficiarioId: dto.beneficiarioId,
              fecha: hoyContableDate(),
              monto: montoBruto,
              saldoPendiente: montoBruto,
              cantidadCuotas: c.cantidadCuotas ?? null,
              estado: EstadoPrestamoEmpleado.VIGENTE,
              observaciones: c.descripcion,
              createdById: userId,
              updatedById: userId,
            },
          });
          prestamoId = nuevoPrestamo.id;
        }

        const conceptoCreado = await tx.liquidacionItemConcepto.create({
          data: {
            liquidacionItemId: item.id,
            tipo: c.tipo,
            descripcion: c.descripcion,
            cantidad: c.cantidad != null ? new Prisma.Decimal(c.cantidad) : null,
            valorUnitario: c.valorUnitario != null ? new Prisma.Decimal(c.valorUnitario) : null,
            monto: montoSignado,
            obraId: c.obraId ?? null,
            categoriaId: c.categoriaId ?? null,
            prestamoId,
            pagadoFuera: c.pagadoFuera ?? false,
            orden: c.orden ?? ordenCursor,
          },
        });

        // Si es concepto pagadoFuera asociado a un adelanto, marcarlo APLICADO
        // y vincularlo al concepto recién creado. Validaciones: el adelanto
        // existe, pertenece al empleado, está PENDIENTE y el monto coincide.
        if (c.pagadoFuera && c.adelantoId) {
          const adelanto = await tx.adelantoEmpleado.findUnique({
            where: { id: c.adelantoId },
          });
          if (!adelanto) throw new BadRequestException(`Adelanto ${c.adelantoId} no encontrado`);
          if (adelanto.beneficiarioId !== dto.beneficiarioId) {
            throw new BadRequestException('El adelanto no pertenece al empleado');
          }
          if (adelanto.estado !== EstadoAdelantoEmpleado.PENDIENTE) {
            throw new BadRequestException(
              `El adelanto ya está en estado ${adelanto.estado}`,
            );
          }
          if (!new Prisma.Decimal(adelanto.monto).equals(montoBruto)) {
            throw new BadRequestException(
              `El monto del concepto ($${montoBruto.toFixed(2)}) no coincide con el del adelanto ($${adelanto.monto})`,
            );
          }
          await tx.adelantoEmpleado.update({
            where: { id: c.adelantoId },
            data: {
              estado: EstadoAdelantoEmpleado.APLICADO,
              liquidacionItemConceptoId: conceptoCreado.id,
              updatedById: userId,
            },
          });
        }

        ordenCursor++;

        subtotal = subtotal.plus(montoSignado);
      }

      const aPagar = subtotal;

      await tx.liquidacionItem.update({
        where: { id: item.id },
        data: { subtotal, aPagar },
      });

      await this.recalcularTotales(tx, liquidacionId, userId);
      return tx.liquidacionItem.findUniqueOrThrow({
        where: { id: item.id },
        include: { conceptos: true },
      });
    });
  }

  async eliminarItem(itemId: string, userId: string) {
    const item = await this.prisma.liquidacionItem.findUnique({
      where: { id: itemId },
      include: { liquidacion: true },
    });
    if (!item) throw new NotFoundException('Item no encontrado');
    return this.prisma.$transaction(async (tx) => {
      await this.revertirEfectosDeConceptos(tx, itemId);
      await tx.liquidacionItem.delete({ where: { id: itemId } });
      await this.recalcularTotales(tx, item.liquidacionId, userId);
      return { ok: true };
    });
  }

  async cambiarEstado(id: string, nuevo: EstadoLiquidacion, userId: string) {
    const liq = await this.findOne(id);
    if (nuevo === EstadoLiquidacion.CERRADA) {
      throw new BadRequestException(
        'El estado CERRADA quedó obsoleto. Usá PAGADA.',
      );
    }
    assertTransition('LiquidacionSemanal', liq.estado, nuevo);

    if (nuevo === EstadoLiquidacion.APROBADA && liq.items.length === 0) {
      throw new BadRequestException('No se puede aprobar una liquidación sin items');
    }

    const actualizada = await this.prisma.liquidacionSemanal.update({
      where: { id },
      data: {
        estado: nuevo,
        updatedById: userId,
      },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'LiquidacionSemanal',
      entidadId: id,
      observacion: `Cambio estado → ${nuevo}`,
    });
    return actualizada;
  }

  /**
   * Paga la liquidación (parcial o total).
   * El movimiento de egreso se imputa por obra según los conceptos positivos:
   *   - Conceptos con obraId → esa obra.
   *   - Conceptos sin obraId → la obra de la liquidación.
   *   - Los conceptos negativos (DEDUCCION, PRESTAMO_APLICACION, VALE) y
   *     NOTA_SALDO no toman imputación — el pago parcial se reparte
   *     proporcionalmente entre los positivos.
   */
  async pagar(liquidacionId: string, dto: PagarLiquidacionDto, userId: string) {
    const liq = await this.findOne(liquidacionId);
    const estadosOk: EstadoLiquidacion[] = [
      EstadoLiquidacion.APROBADA,
      EstadoLiquidacion.PAGADA_PARCIAL,
    ];
    if (!estadosOk.includes(liq.estado)) {
      throw new BadRequestException(
        `No se puede pagar una liquidación en estado ${liq.estado}`,
      );
    }

    const totalAPagar = new Prisma.Decimal(liq.totalAPagar);
    const totalPagado = new Prisma.Decimal(liq.totalPagado);
    const saldoPendiente = totalAPagar.minus(totalPagado);
    if (saldoPendiente.lte(0)) {
      throw new BadRequestException('La liquidación ya está completamente pagada');
    }

    const montoAPagar = dto.monto
      ? new Prisma.Decimal(Number(dto.monto).toFixed(2))
      : saldoPendiente;
    if (montoAPagar.lte(0)) {
      throw new BadRequestException('El monto a pagar debe ser mayor a 0');
    }
    if (montoAPagar.gt(saldoPendiente)) {
      throw new BadRequestException(
        `El monto ($${montoAPagar.toFixed(2)}) supera el saldo pendiente ($${saldoPendiente.toFixed(2)})`,
      );
    }

    const caja = await this.prisma.caja.findUnique({ where: { id: dto.cajaId } });
    if (!caja || !caja.activo) throw new BadRequestException('Caja inválida o inactiva');

    // Cotización del día (congela el movimiento)
    const ultima = await this.cotizaciones.ultimaCotizacion('BLUE');
    const cotizacionNum = ultima ? Number(ultima.venta) : 1;
    const cotizacionTipo: CotizacionTipo = ultima ? CotizacionTipo.BLUE_VENTA : CotizacionTipo.MANUAL;

    const fechaPago = dto.fechaPago ?? new Date();

    // Agrupar positivos por obra para las imputaciones
    const imputacionesPorObra = this.calcularImputacionesPorObra(liq, montoAPagar);

    // Beneficiario del movimiento (reunión Dani 2/12): si la liquidación tiene
    // UN solo item (ej. una certificación individual a Paez), el movimiento
    // debe llevar ese beneficiario para poder filtrar después en Billetera.
    // Si hay varios items (liquidación semanal con N empleados), no hay un
    // beneficiario único — queda en null.
    const beneficiarioMov =
      liq.items.length === 1 ? liq.items[0].beneficiarioId ?? null : null;

    return this.prisma.$transaction(async (tx) => {
      const grupoId = randomUUID();
      const montoNum = Number(montoAPagar.toFixed(2));
      const montoArs =
        caja.moneda === Moneda.ARS ? montoNum.toFixed(2) : usdAArs(montoNum, cotizacionNum).toFixed(2);
      const montoUsd =
        caja.moneda === Moneda.USD ? montoNum.toFixed(2) : arsAUsd(montoNum, cotizacionNum).toFixed(2);

      // Movimiento EGRESO con imputaciones por obra según conceptos
      const mov = await tx.movimiento.create({
        data: {
          tipo: TipoMovimiento.EGRESO,
          fecha: fechaPago,
          cajaId: caja.id,
          moneda: caja.moneda,
          monto: montoAPagar,
          medioPago: dto.medioPago,
          descripcion: dto.observaciones ?? `Pago liquidación · ${liq.obra.nombre}`,
          cotizacion: new Prisma.Decimal(cotizacionNum),
          cotizacionTipo,
          montoArs: new Prisma.Decimal(montoArs),
          montoUsd: new Prisma.Decimal(montoUsd),
          categoriaId: dto.categoriaId ?? null,
          beneficiarioId: beneficiarioMov,
          grupoId,
          origen: OrigenMovimiento.LIQUIDACION,
          origenId: liq.id,
          estado: EstadoMovimiento.CONFIRMADO,
          createdById: userId,
          updatedById: userId,
          imputaciones: {
            create: imputacionesPorObra.map((i) => ({
              obraId: i.obraId,
              monto: new Prisma.Decimal(i.monto.toFixed(2)),
              porcentaje: new Prisma.Decimal(i.porcentaje.toFixed(4)),
            })),
          },
        },
      });

      // LiquidacionPago vinculado al movimiento
      await tx.liquidacionPago.create({
        data: {
          liquidacionId,
          movimientoId: mov.id,
          monto: montoAPagar,
          fecha: fechaPago,
          medioPago: dto.medioPago,
          cajaId: caja.id,
          observaciones: dto.observaciones,
          createdById: userId,
        },
      });

      const nuevoTotalPagado = totalPagado.plus(montoAPagar);
      const seCompleto = nuevoTotalPagado.gte(totalAPagar);
      const nuevoEstado = seCompleto
        ? EstadoLiquidacion.PAGADA
        : EstadoLiquidacion.PAGADA_PARCIAL;

      await tx.liquidacionSemanal.update({
        where: { id: liquidacionId },
        data: {
          totalPagado: nuevoTotalPagado,
          estado: nuevoEstado,
          updatedById: userId,
        },
      });

      // Si se completó el pago, marcar items pagados y generar recibos
      const recibosCreados: string[] = [];
      if (seCompleto) {
        await tx.liquidacionItem.updateMany({
          where: { liquidacionId },
          data: { pagado: true, fechaPago },
        });
        for (const item of liq.items) {
          if (Number(item.aPagar) <= 0) continue;
          const recibo = await tx.recibo.create({
            data: {
              fecha: fechaPago,
              beneficiarioId: item.beneficiarioId,
              monto: item.aPagar,
              moneda: caja.moneda,
              concepto: `Pago semanal · ${liq.semanaInicio.toISOString().slice(0, 10)} al ${liq.semanaFin.toISOString().slice(0, 10)} · ${liq.obra.nombre} · ${item.nombreLibre}`,
              generadoPorId: userId,
            },
          });
          recibosCreados.push(recibo.id);
        }
      }

      void this.audit.registrar({
        usuarioId: userId,
        accion: 'ACTUALIZAR',
        entidad: 'LiquidacionSemanal',
        entidadId: liquidacionId,
        observacion: `Pago $${montoAPagar.toFixed(2)} · ${seCompleto ? 'cerrada' : 'parcial'}`,
      });

      return {
        movimientoId: mov.id,
        montoPagado: montoAPagar.toFixed(2),
        saldoPendiente: totalAPagar.minus(nuevoTotalPagado).toFixed(2),
        estado: nuevoEstado,
        recibosCreados,
      };
    });
  }

  // ---------- helpers ----------

  private validarConceptos(conceptos: ConceptoInput[], beneficiarioId: string | undefined) {
    const conPrestamoApp = conceptos.some(
      (c) => c.tipo === TipoConceptoLiquidacion.PRESTAMO_APLICACION,
    );
    const conPrestamoEnt = conceptos.some(
      (c) => c.tipo === TipoConceptoLiquidacion.PRESTAMO_ENTREGADO,
    );
    if ((conPrestamoApp || conPrestamoEnt) && !beneficiarioId) {
      throw new BadRequestException('Préstamos (entregados o aplicados) requieren beneficiario');
    }
    for (const c of conceptos) {
      if (
        c.tipo === TipoConceptoLiquidacion.PRESTAMO_APLICACION &&
        !c.prestamoId
      ) {
        throw new BadRequestException(
          'Concepto PRESTAMO_APLICACION: falta prestamoId',
        );
      }
      if (c.monto < 0) {
        throw new BadRequestException(
          'El monto del concepto siempre se envía positivo; el signo lo pone el sistema según el tipo',
        );
      }
      // A3 (acta 2026-12-10): un JORNAL con días cargados y jornal $0 es un
      // error del operador (olvido de poner el valor). Se bloquea para que
      // no vuelva a pasar lo de Gallardo Pablo — 5 días en 0 que recién se
      // descubrieron al separar la plata.
      if (
        c.tipo === TipoConceptoLiquidacion.JORNAL &&
        (c.cantidad ?? 0) > 0 &&
        (!c.valorUnitario || c.valorUnitario <= 0)
      ) {
        throw new BadRequestException(
          'Hay días cargados con jornal en $0. Poné el jornal del empleado antes de guardar.',
        );
      }
      if (
        c.tipo === TipoConceptoLiquidacion.HORAS_EXTRA &&
        (c.cantidad ?? 0) > 0 &&
        (!c.valorUnitario || c.valorUnitario <= 0)
      ) {
        throw new BadRequestException(
          'Hay horas extra cargadas con valor $0. Poné el valor de la hora extra antes de guardar.',
        );
      }
    }
  }

  private async revertirEfectosDeConceptos(tx: Prisma.TransactionClient, itemId: string) {
    // 1. Aplicaciones de préstamo: devolver el monto al saldoPendiente
    const aplicaciones = await tx.prestamoAplicacion.findMany({
      where: { liquidacionItemId: itemId },
    });
    for (const ap of aplicaciones) {
      const prestamo = await tx.prestamoEmpleado.findUnique({
        where: { id: ap.prestamoId },
        select: { saldoPendiente: true, estado: true },
      });
      if (!prestamo) continue;
      if (prestamo.estado === EstadoPrestamoEmpleado.ANULADO) continue;
      const nuevoSaldo = new Prisma.Decimal(prestamo.saldoPendiente).plus(ap.monto);
      await tx.prestamoEmpleado.update({
        where: { id: ap.prestamoId },
        data: {
          saldoPendiente: nuevoSaldo,
          estado: nuevoSaldo.gt(0)
            ? EstadoPrestamoEmpleado.VIGENTE
            : EstadoPrestamoEmpleado.SALDADO,
        },
      });
    }

    // 2. Préstamos entregados (nacidos desde un concepto): anular los que
    //    todavía no tienen aplicaciones (saldoPendiente == monto).
    //    Si alguien ya empezó a descontar, el préstamo permanece (no podemos
    //    "deshacer" si otro item ya lo aplicó); se marca manualmente.
    const conceptosEntregados = await tx.liquidacionItemConcepto.findMany({
      where: { liquidacionItemId: itemId, tipo: TipoConceptoLiquidacion.PRESTAMO_ENTREGADO },
    });
    for (const c of conceptosEntregados) {
      if (!c.prestamoId) continue;
      const prestamo = await tx.prestamoEmpleado.findUnique({
        where: { id: c.prestamoId },
        include: { aplicaciones: true },
      });
      if (!prestamo) continue;
      if (prestamo.aplicaciones.length === 0 && prestamo.movimientoId == null) {
        // Nadie lo tocó ni se pagó aún; podemos eliminarlo.
        await tx.prestamoEmpleado.delete({ where: { id: c.prestamoId } });
      }
    }

    // 3. Adelantos aplicados por conceptos pagadoFuera: revertir a PENDIENTE
    //    para que vuelvan a aparecer en la próxima liquidación que armen.
    const adelantosAplicados = await tx.adelantoEmpleado.findMany({
      where: { liquidacionItemConcepto: { liquidacionItemId: itemId } },
      select: { id: true },
    });
    for (const a of adelantosAplicados) {
      await tx.adelantoEmpleado.update({
        where: { id: a.id },
        data: {
          estado: EstadoAdelantoEmpleado.PENDIENTE,
          liquidacionItemConceptoId: null,
        },
      });
    }
  }

  /**
   * Reparte el monto a pagar entre las obras según los conceptos positivos.
   * - Si todos los positivos apuntan a la obra de la liquidación: una sola imputación 100%.
   * - Si hay conceptos con obraId distinto: se arma el mapa obra → monto y
   *   se saca el porcentaje proporcional. Ajuste de redondeo sobre la última.
   */
  private calcularImputacionesPorObra(
    liq: Awaited<ReturnType<LiquidacionesService['findOne']>>,
    montoAPagar: Prisma.Decimal,
  ): Array<{ obraId: string; monto: number; porcentaje: number }> {
    const obraPorDefecto = liq.obraId;
    const positivosPorObra = new Map<string, Prisma.Decimal>();
    let totalPositivos = new Prisma.Decimal(0);

    for (const item of liq.items) {
      for (const c of item.conceptos) {
        const signo = SIGNO_POR_TIPO[c.tipo];
        if (signo !== 1) continue;
        const obraId = c.obraId ?? obraPorDefecto;
        const monto = new Prisma.Decimal(c.monto).abs();
        positivosPorObra.set(
          obraId,
          (positivosPorObra.get(obraId) ?? new Prisma.Decimal(0)).plus(monto),
        );
        totalPositivos = totalPositivos.plus(monto);
      }
    }

    // Caso borde: no hay positivos (todos los items son NOTA_SALDO o solo descuentos).
    // Pagar con una única imputación 100% a la obra de la liquidación.
    if (totalPositivos.lte(0)) {
      return [
        {
          obraId: obraPorDefecto,
          monto: Number(montoAPagar.toFixed(2)),
          porcentaje: 100,
        },
      ];
    }

    const resultado: Array<{ obraId: string; monto: number; porcentaje: number }> = [];
    const entries = [...positivosPorObra.entries()];
    let acumuladoMonto = new Prisma.Decimal(0);
    let acumuladoPct = new Prisma.Decimal(0);

    for (let i = 0; i < entries.length; i++) {
      const [obraId, aporte] = entries[i];
      const esUltima = i === entries.length - 1;
      let montoObra: Prisma.Decimal;
      let pctObra: Prisma.Decimal;

      if (esUltima) {
        // Absorbe el redondeo
        montoObra = montoAPagar.minus(acumuladoMonto);
        pctObra = new Prisma.Decimal(100).minus(acumuladoPct);
      } else {
        const proporcion = aporte.div(totalPositivos);
        montoObra = montoAPagar.mul(proporcion);
        montoObra = new Prisma.Decimal(montoObra.toFixed(2));
        pctObra = proporcion.mul(100);
        pctObra = new Prisma.Decimal(pctObra.toFixed(4));
        acumuladoMonto = acumuladoMonto.plus(montoObra);
        acumuladoPct = acumuladoPct.plus(pctObra);
      }

      resultado.push({
        obraId,
        monto: Number(montoObra.toFixed(2)),
        porcentaje: Number(pctObra.toFixed(4)),
      });
    }
    return resultado;
  }

  private async recalcularTotales(
    tx: Prisma.TransactionClient,
    liquidacionId: string,
    userId: string,
  ) {
    const liqPrev = await tx.liquidacionSemanal.findUniqueOrThrow({
      where: { id: liquidacionId },
      select: { estado: true },
    });
    const items = await tx.liquidacionItem.findMany({
      where: { liquidacionId },
      include: { conceptos: true },
    });

    let totalBruto = new Prisma.Decimal(0);
    let totalDescuentos = new Prisma.Decimal(0);
    let totalAPagar = new Prisma.Decimal(0);
    for (const item of items) {
      totalAPagar = totalAPagar.plus(item.aPagar);
      for (const c of item.conceptos) {
        const signo = SIGNO_POR_TIPO[c.tipo];
        if (signo === 1) totalBruto = totalBruto.plus(new Prisma.Decimal(c.monto).abs());
        if (signo === -1) totalDescuentos = totalDescuentos.plus(new Prisma.Decimal(c.monto).abs());
      }
    }
    // Solo cuentan los pagos cuyo movimiento sigue vigente: si el egreso se
    // mandó a la papelera o se anuló en Billetera, ese pago deja de contar.
    const pagos = await tx.liquidacionPago.findMany({
      where: { liquidacionId, ...PAGO_VIGENTE },
      select: { monto: true },
    });
    const totalPagado = pagos.reduce(
      (acc, p) => acc.plus(p.monto),
      new Prisma.Decimal(0),
    );

    // A4 (acta 2026-12-10): recalcular estado post-edición.
    // - Si se editó post-pago y el nuevo total es mayor que lo pagado → PAGADA_PARCIAL.
    // - Si el pagado ya alcanza o supera el nuevo total → PAGADA.
    // - Si baja por debajo de lo pagado: queda "sobrepagado" (totalPagado > totalAPagar).
    //   TODO: modelar esto como saldo a favor del empleado (AdelantoEmpleado
    //   automático que se aplique en la próxima certificación). Hoy se muestra
    //   el sobrepago como información y Dani decide qué hacer.
    let nuevoEstado = liqPrev.estado;
    const puedeAjustarse: EstadoLiquidacion[] = [
      EstadoLiquidacion.APROBADA,
      EstadoLiquidacion.PAGADA_PARCIAL,
      EstadoLiquidacion.PAGADA,
      EstadoLiquidacion.CERRADA, // legacy: si queda alguna, la promovemos.
    ];
    if (puedeAjustarse.includes(liqPrev.estado)) {
      if (totalPagado.gte(totalAPagar) && totalAPagar.gt(0)) {
        nuevoEstado = EstadoLiquidacion.PAGADA;
      } else if (totalPagado.gt(0) && totalPagado.lt(totalAPagar)) {
        nuevoEstado = EstadoLiquidacion.PAGADA_PARCIAL;
      } else if (totalPagado.isZero()) {
        nuevoEstado = EstadoLiquidacion.APROBADA;
      }
    }

    await tx.liquidacionSemanal.update({
      where: { id: liquidacionId },
      data: {
        totalBruto,
        totalDescuentos,
        totalAPagar,
        totalPagado,
        estado: nuevoEstado,
        updatedById: userId,
      },
    });

    // Si dejó de estar saldada (ej. se borró el pago en Billetera), los items
    // vuelven a figurar como no pagados.
    if (liqPrev.estado === EstadoLiquidacion.PAGADA && nuevoEstado !== EstadoLiquidacion.PAGADA) {
      await tx.liquidacionItem.updateMany({
        where: { liquidacionId },
        data: { pagado: false, fechaPago: null },
      });
    }
  }

  /**
   * Billetera avisa que estos movimientos se mandaron a la papelera, se
   * restauraron o se anularon: recalcula lo pagado de las certificaciones /
   * liquidaciones que pagaban.
   */
  async sincronizarPagos(
    tx: Prisma.TransactionClient,
    movimientoIds: string[],
    userId: string,
  ): Promise<string[]> {
    if (movimientoIds.length === 0) return [];
    const pagos = await tx.liquidacionPago.findMany({
      where: { movimientoId: { in: movimientoIds } },
      select: { liquidacionId: true },
    });
    const liquidacionIds = [...new Set(pagos.map((p) => p.liquidacionId))];
    for (const id of liquidacionIds) {
      await this.recalcularTotales(tx, id, userId);
    }
    return liquidacionIds;
  }
}
