import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TipoBeneficiario } from '@prisma/client';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Writable } from 'node:stream';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { keyPermiso, PERMISOS_POR_ROL } from '../auth/permisos/roles';
import type {
  ActualizarJornalDto,
  CreateEmpleadoDto,
  FiltrosEmpleadoDto,
  UpdateEmpleadoDto,
} from './dto/empleados.dto';
import { cargarEmpleadosIniciales } from './empleados-seed';
import { calcularValorHoraExtra, formatearFechaContable, hoyContableDate, ZONA_HORARIA } from '@cardi/shared';

/**
 * Devuelve el `valorHoraExtra` como Prisma.Decimal a partir del jornal.
 * La hora extra es un campo derivado: jornal/8 (sin recargo). Cualquier valor
 * que llegue desde el frontend se ignora a propósito — ver A1 del acta
 * 2026-12-10.
 */
function deriveHoraExtra(jornal: Prisma.Decimal | null): Prisma.Decimal | null {
  const d = calcularValorHoraExtra(jornal ? jornal.toString() : null);
  return d ? new Prisma.Decimal(d.toFixed(2)) : null;
}

/**
 * Empleados: ABM sobre Beneficiario(EMPLEADO) + EmpleadoLegajo.
 * El jornal se cambia en un endpoint aparte que mantiene historial.
 * La vista de detalle incluye liquidaciones y préstamos.
 */
@Injectable()
export class EmpleadosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditoriaService,
  ) {}

  findAll(filtros: FiltrosEmpleadoDto, user: AuthenticatedUser) {
    const where: Prisma.BeneficiarioWhereInput = {
      tipo: TipoBeneficiario.EMPLEADO,
    };
    if (filtros.activo !== undefined) where.activo = filtros.activo;
    if (filtros.q) {
      where.OR = [
        { nombre: { contains: filtros.q, mode: 'insensitive' } },
        { cuitCuil: { contains: filtros.q } },
      ];
    }
    const legajoFilter: Prisma.EmpleadoLegajoWhereInput = {};
    if (filtros.empresaId) legajoFilter.empresaId = filtros.empresaId;
    if (filtros.categoriaId) legajoFilter.categoriaId = filtros.categoriaId;
    if (filtros.obraId) legajoFilter.obraActualId = filtros.obraId;
    if (filtros.situacionFiscal) legajoFilter.situacionFiscal = filtros.situacionFiscal;
    if (Object.keys(legajoFilter).length > 0) {
      where.legajo = legajoFilter;
    }

    const puedeVer = this.puedeVerSensibles(user);
    return this.prisma.beneficiario.findMany({
      where,
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
      include: {
        legajo: puedeVer
          ? {
              include: {
                empresa: { select: { id: true, nombre: true } },
                categoria: { select: { id: true, codigo: true, nombre: true } },
                // La certificación los usa para precargar el jornal de viaje.
                jornalesZona: { orderBy: { nombre: 'asc' } },
              },
            }
          : { select: { situacionFiscal: true, empresaId: true, categoriaId: true, obraActualId: true } },
      },
    });
  }

  async findOne(id: string, user: AuthenticatedUser) {
    const puedeVer = this.puedeVerSensibles(user);
    const emp = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: {
        legajo: puedeVer
          ? {
              include: {
                empresa: { select: { id: true, nombre: true } },
                categoria: { select: { id: true, codigo: true, nombre: true, jornal: true } },
                historialJornales: {
                  orderBy: { vigenteDesde: 'desc' },
                },
              },
            }
          : { select: { situacionFiscal: true, empresaId: true, categoriaId: true, obraActualId: true } },
        aliases: true,
      },
    });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO) {
      throw new NotFoundException('Empleado no encontrado');
    }
    return emp;
  }

  async liquidacionesDe(id: string) {
    await this.prisma.beneficiario.findUniqueOrThrow({ where: { id } });
    return this.prisma.liquidacionItem.findMany({
      where: { beneficiarioId: id },
      include: {
        liquidacion: {
          select: {
            id: true,
            semanaInicio: true,
            semanaFin: true,
            estado: true,
            obra: { select: { id: true, nombre: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async prestamosDe(id: string) {
    await this.prisma.beneficiario.findUniqueOrThrow({ where: { id } });
    return this.prisma.prestamoEmpleado.findMany({
      where: { beneficiarioId: id },
      orderBy: [{ estado: 'asc' }, { fecha: 'desc' }],
    });
  }

  async create(dto: CreateEmpleadoDto, userId: string) {
    const hoy = hoyContableDate();

    // Si se asigna una categoría y no viene jornal propio, se hereda.
    // `valorHoraExtra` se deriva siempre del jornal (jornal/8), ignorando el DTO.
    let jornalDecimal = dto.jornal != null ? new Prisma.Decimal(dto.jornal.toFixed(2)) : null;
    let jornalMotivo = 'Jornal inicial';

    if (dto.categoriaId && jornalDecimal == null) {
      const cat = await this.prisma.categoriaEmpleado.findUnique({
        where: { id: dto.categoriaId },
      });
      if (!cat) throw new NotFoundException('Categoría no encontrada');
      if (cat.jornal) {
        jornalDecimal = new Prisma.Decimal(cat.jornal);
        jornalMotivo = `Heredado de categoría "${cat.nombre}"`;
      }
    }

    const valorHoraExtraDecimal = deriveHoraExtra(jornalDecimal);

    const creado = await this.prisma.$transaction(async (tx) => {
      const beneficiario = await tx.beneficiario.create({
        data: {
          tipo: TipoBeneficiario.EMPLEADO,
          nombre: dto.nombre.trim(),
          cuitCuil: dto.cuitCuil?.trim() || null,
          contacto: dto.contacto?.trim() || null,
          observaciones: dto.observaciones?.trim() || null,
          createdById: userId,
          updatedById: userId,
          legajo: {
            create: {
              fechaIngreso: dto.fechaIngreso,
              dni: dto.dni?.trim() || null,
              empresaId: dto.empresaId ?? null,
              categoriaId: dto.categoriaId ?? null,
              situacionFiscal: dto.situacionFiscal,
              jornal: jornalDecimal,
              valorHoraExtra: valorHoraExtraDecimal,
              obraActualId: dto.obraActualId ?? null,
            },
          },
          aliases: dto.aliases?.length
            ? { createMany: { data: dto.aliases.map((alias) => ({ alias })) } }
            : undefined,
        },
        include: { legajo: true },
      });

      // Si tiene jornal, dejo la primera entrada en el historial
      if (jornalDecimal && beneficiario.legajo) {
        await tx.empleadoJornalHistorico.create({
          data: {
            legajoId: beneficiario.legajo.id,
            jornal: jornalDecimal,
            valorHoraExtra: valorHoraExtraDecimal,
            vigenteDesde: hoy,
            motivo: jornalMotivo,
            createdById: userId,
          },
        });
      }

      return beneficiario;
    });

    void this.audit.registrar({
      usuarioId: userId,
      accion: 'CREAR',
      entidad: 'Empleado',
      entidadId: creado.id,
      observacion: `Alta empleado "${creado.nombre}"`,
    });
    return creado;
  }

  async update(id: string, dto: UpdateEmpleadoDto, userId: string) {
    const antes = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: { legajo: true },
    });
    if (!antes || antes.tipo !== TipoBeneficiario.EMPLEADO) {
      throw new NotFoundException('Empleado no encontrado');
    }

    const despues = await this.prisma.$transaction(async (tx) => {
      // Campos del beneficiario
      await tx.beneficiario.update({
        where: { id },
        data: {
          nombre: dto.nombre?.trim(),
          cuitCuil: dto.cuitCuil !== undefined ? dto.cuitCuil?.trim() || null : undefined,
          contacto: dto.contacto !== undefined ? dto.contacto?.trim() || null : undefined,
          observaciones:
            dto.observaciones !== undefined ? dto.observaciones?.trim() || null : undefined,
          activo: dto.activo,
          updatedById: userId,
        },
      });

      // Campos del legajo (sin jornal — eso va por /jornal)
      if (
        dto.dni !== undefined ||
        dto.empresaId !== undefined ||
        dto.categoriaId !== undefined ||
        dto.situacionFiscal !== undefined ||
        dto.fechaIngreso !== undefined ||
        dto.obraActualId !== undefined
      ) {
        await tx.empleadoLegajo.update({
          where: { beneficiarioId: id },
          data: {
            dni: dto.dni !== undefined ? dto.dni?.trim() || null : undefined,
            empresaId: dto.empresaId !== undefined ? dto.empresaId : undefined,
            categoriaId: dto.categoriaId !== undefined ? dto.categoriaId : undefined,
            situacionFiscal: dto.situacionFiscal,
            fechaIngreso: dto.fechaIngreso,
            obraActualId: dto.obraActualId !== undefined ? dto.obraActualId : undefined,
          },
        });
      }

      return tx.beneficiario.findUniqueOrThrow({
        where: { id },
        include: { legajo: true, aliases: true },
      });
    });

    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'Empleado',
      entidadId: id,
      observacion: `Edición de empleado "${despues.nombre}"`,
    });
    return despues;
  }

  /**
   * Cambia el jornal del empleado y crea una entrada en EmpleadoJornalHistorico.
   * El legajo guarda el valor vigente (desnormalizado).
   */
  async actualizarJornal(id: string, dto: ActualizarJornalDto, userId: string) {
    const emp = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: { legajo: true },
    });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO || !emp.legajo) {
      throw new NotFoundException('Empleado no encontrado');
    }

    const jornal = new Prisma.Decimal(dto.jornal.toFixed(2));
    // Hora extra con 3 fuentes posibles, en orden de prioridad:
    //  1) override explícito en el DTO (ej. 1,5x) → se respeta.
    //  2) el legajo ya tenía un override manual (HE anterior ≠ jornal/8 vieja)
    //     → se preserva. Evita que cambiar el jornal pise el manual configurado.
    //  3) default: jornal/8.
    const jornalViejo = emp.legajo.jornal;
    const heVieja = emp.legajo.valorHoraExtra;
    const autoViejo =
      jornalViejo && Number(jornalViejo) > 0 ? Number(jornalViejo) / 8 : null;
    const estabaEnManual =
      heVieja != null &&
      autoViejo != null &&
      Math.abs(Number(heVieja) - autoViejo) > 0.01;
    const valorHoraExtra =
      dto.valorHoraExtra != null
        ? new Prisma.Decimal(dto.valorHoraExtra.toFixed(2))
        : estabaEnManual
          ? new Prisma.Decimal(Number(heVieja).toFixed(2))
          : deriveHoraExtra(jornal);
    const vigenteDesde = dto.vigenteDesde ?? new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const hist = await tx.empleadoJornalHistorico.create({
        data: {
          legajoId: emp.legajo!.id,
          jornal,
          valorHoraExtra,
          vigenteDesde,
          motivo: dto.motivo,
          createdById: userId,
        },
      });

      await tx.empleadoLegajo.update({
        where: { id: emp.legajo!.id },
        data: {
          jornal,
          valorHoraExtra,
        },
      });

      return hist;
    });

    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'EmpleadoLegajo',
      entidadId: emp.legajo.id,
      observacion: `Cambio jornal → $${jornal.toFixed(2)}${dto.motivo ? ` (${dto.motivo})` : ''}`,
    });
    return result;
  }

  /**
   * Setea el valor hora extra del operario SIN tocar el jornal ni generar
   * entrada de historial (es un setting del legajo, no un cambio de jornal).
   *
   * - `valor` número → override manual (ej. operarios que cobran 1,5x).
   * - `valor` null   → vuelve al automático = jornal/8.
   *
   * Reportado por Marcelo tras testear el acta 2026-12-10 (A1).
   */
  async configurarHoraExtra(
    id: string,
    valor: number | null,
    userId: string,
  ) {
    const emp = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: { legajo: true },
    });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO || !emp.legajo) {
      throw new NotFoundException('Empleado no encontrado');
    }
    const nuevo =
      valor !== null
        ? new Prisma.Decimal(valor.toFixed(2))
        : deriveHoraExtra(emp.legajo.jornal ?? null);

    const actualizado = await this.prisma.empleadoLegajo.update({
      where: { id: emp.legajo.id },
      data: { valorHoraExtra: nuevo },
    });

    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'EmpleadoLegajo',
      entidadId: emp.legajo.id,
      observacion:
        valor !== null
          ? `Hora extra manual → $${nuevo?.toFixed(2) ?? '0'}`
          : 'Hora extra vuelve a automático (jornal/8)',
    });
    return actualizado;
  }

  // ===== Jornales por zona (reunión Marcelo 2026-12-17) =====

  /** Lista los jornales por zona de un empleado. */
  async listarJornalesZona(id: string) {
    const emp = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: { legajo: { include: { jornalesZona: { orderBy: { nombre: 'asc' } } } } },
    });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO || !emp.legajo) {
      throw new NotFoundException('Empleado no encontrado');
    }
    return emp.legajo.jornalesZona;
  }

  /** Crea un jornal por zona (ej. "Interior"). Nombre único por legajo. */
  async crearJornalZona(
    id: string,
    data: { nombre: string; monto: number; valorHoraExtra?: number },
    userId: string,
  ) {
    const emp = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: { legajo: true },
    });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO || !emp.legajo) {
      throw new NotFoundException('Empleado no encontrado');
    }
    const nombre = data.nombre.trim();
    if (!nombre) throw new BadRequestException('El nombre de la zona es obligatorio');
    try {
      const creada = await this.prisma.empleadoJornalZona.create({
        data: {
          legajoId: emp.legajo.id,
          nombre,
          monto: new Prisma.Decimal(data.monto.toFixed(2)),
          valorHoraExtra:
            data.valorHoraExtra != null
              ? new Prisma.Decimal(data.valorHoraExtra.toFixed(2))
              : deriveHoraExtra(new Prisma.Decimal(data.monto.toFixed(2))),
        },
      });
      void this.audit.registrar({
        usuarioId: userId,
        accion: 'CREAR',
        entidad: 'EmpleadoJornalZona',
        entidadId: creada.id,
        observacion: `${nombre} → $${data.monto.toFixed(2)}`,
      });
      return creada;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException(`Ya existe una zona con nombre "${nombre}"`);
      }
      throw e;
    }
  }

  /** Actualiza monto/HE/nombre de un jornal por zona. */
  async actualizarJornalZona(
    id: string,
    zonaId: string,
    data: { nombre?: string; monto?: number; valorHoraExtra?: number | null },
    userId: string,
  ) {
    const zona = await this.prisma.empleadoJornalZona.findUnique({
      where: { id: zonaId },
      include: { legajo: { include: { beneficiario: true } } },
    });
    if (!zona || zona.legajo.beneficiarioId !== id) {
      throw new NotFoundException('Jornal de zona no encontrado');
    }
    const nuevoMonto =
      data.monto != null ? new Prisma.Decimal(data.monto.toFixed(2)) : zona.monto;
    const actualizada = await this.prisma.empleadoJornalZona.update({
      where: { id: zonaId },
      data: {
        nombre: data.nombre?.trim() || zona.nombre,
        monto: nuevoMonto,
        valorHoraExtra:
          data.valorHoraExtra === null
            ? deriveHoraExtra(nuevoMonto)
            : data.valorHoraExtra != null
              ? new Prisma.Decimal(data.valorHoraExtra.toFixed(2))
              : data.monto != null
                ? deriveHoraExtra(nuevoMonto) // si cambió el monto y no vino HE, recalcular
                : zona.valorHoraExtra,
      },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'EmpleadoJornalZona',
      entidadId: zonaId,
    });
    return actualizada;
  }

  /** Elimina un jornal por zona. */
  async eliminarJornalZona(id: string, zonaId: string, userId: string) {
    const zona = await this.prisma.empleadoJornalZona.findUnique({
      where: { id: zonaId },
      include: { legajo: { include: { beneficiario: true } } },
    });
    if (!zona || zona.legajo.beneficiarioId !== id) {
      throw new NotFoundException('Jornal de zona no encontrado');
    }
    await this.prisma.empleadoJornalZona.delete({ where: { id: zonaId } });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ELIMINAR',
      entidad: 'EmpleadoJornalZona',
      entidadId: zonaId,
      observacion: zona.nombre,
    });
    return { ok: true };
  }

  async historialJornales(id: string) {
    const emp = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: { legajo: { include: { historialJornales: { orderBy: { vigenteDesde: 'desc' } } } } },
    });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO || !emp.legajo) {
      throw new NotFoundException('Empleado no encontrado');
    }
    return emp.legajo.historialJornales;
  }

  /**
   * Importa empleados iniciales del Excel del cliente (nov 2026).
   * Idempotente: no duplica ni pisa datos editados manualmente.
   */
  async cargarIniciales(userId: string) {
    const resultado = await cargarEmpleadosIniciales(this.prisma);
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'CREAR',
      entidad: 'Empleado',
      observacion: `Carga inicial: ${resultado.creados} creados · ${resultado.actualizados} actualizados · ${resultado.total} total`,
    });
    return resultado;
  }

  async desactivar(id: string, userId: string) {
    const emp = await this.prisma.beneficiario.findUnique({ where: { id } });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO) {
      throw new NotFoundException('Empleado no encontrado');
    }
    if (!emp.activo) return emp;
    return this.prisma.beneficiario.update({
      where: { id },
      data: { activo: false, updatedById: userId },
    });
  }

  /**
   * Devuelve el jornal (y valorHoraExtra) vigente del empleado a una fecha.
   * Si no hay historial, usa el valor actual del legajo.
   * Útil para liquidar semanas pasadas con el jornal correcto.
   */
  async jornalVigenteA(beneficiarioId: string, fecha: Date) {
    const legajo = await this.prisma.empleadoLegajo.findUnique({
      where: { beneficiarioId },
    });
    if (!legajo) throw new BadRequestException('El beneficiario no tiene legajo');
    const hist = await this.prisma.empleadoJornalHistorico.findFirst({
      where: { legajoId: legajo.id, vigenteDesde: { lte: fecha } },
      orderBy: { vigenteDesde: 'desc' },
    });
    if (hist) {
      return {
        jornal: Number(hist.jornal),
        valorHoraExtra: hist.valorHoraExtra ? Number(hist.valorHoraExtra) : 0,
        origen: 'historial' as const,
        vigenteDesde: hist.vigenteDesde,
      };
    }
    return {
      jornal: legajo.jornal ? Number(legajo.jornal) : 0,
      valorHoraExtra: legajo.valorHoraExtra ? Number(legajo.valorHoraExtra) : 0,
      origen: 'legajo' as const,
      vigenteDesde: null,
    };
  }

  // ================= PDF ==================

  /**
   * PDF de la nómina de empleados. Si vienen `ids`, solo esos; si no, todos
   * los activos ordenados por nombre. Reunión Dani 2/12.
   */
  async renderNominaPdf(ids: string[] | undefined, out: Writable) {
    const where: Prisma.BeneficiarioWhereInput = {
      tipo: TipoBeneficiario.EMPLEADO,
      activo: true,
    };
    if (ids && ids.length > 0) where.id = { in: ids };

    const empleados = await this.prisma.beneficiario.findMany({
      where,
      orderBy: [{ nombre: 'asc' }],
      include: {
        legajo: {
          include: {
            empresa: { select: { nombre: true } },
            categoria: { select: { codigo: true, nombre: true } },
          },
        },
      },
    });

    const logoPath = this.resolverLogoPath();
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
    doc.pipe(out);

    const PRIMARY = '#4390B6';
    const TEXT = '#111827';
    const MUTED = '#6b7280';

    // Header
    if (logoPath) {
      try {
        doc.image(logoPath, 30, 22, { width: 25 });
      } catch {
        // ignorar
      }
    }
    doc.fontSize(15).fillColor(TEXT).text('Nómina de empleados', 65, 24);
    doc
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(
        `Generado el ${new Date().toLocaleString('es-AR', { timeZone: ZONA_HORARIA })} · ${empleados.length} empleado${empleados.length === 1 ? '' : 's'}`,
        65,
        43,
      );
    doc.moveTo(30, 60).lineTo(doc.page.width - 30, 60).strokeColor(PRIMARY).lineWidth(1).stroke();

    // Tabla
    const columnas = [
      { label: 'Nombre y apellido', x: 30, w: 195 },
      { label: 'CUIT', x: 230, w: 90 },
      { label: 'DNI', x: 325, w: 65 },
      { label: 'Empresa', x: 395, w: 70 },
      { label: 'Categoría', x: 470, w: 90 },
      { label: 'Jornal', x: 565, w: 70, align: 'right' as const },
      { label: 'Hora extra', x: 640, w: 70, align: 'right' as const },
      { label: 'Situación', x: 715, w: 90 },
    ];

    let y = 75;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(PRIMARY);
    for (const c of columnas) {
      doc.text(c.label, c.x, y, { width: c.w, align: c.align ?? 'left', lineBreak: false });
    }
    y += 12;
    doc.moveTo(30, y).lineTo(doc.page.width - 30, y).strokeColor('#e5e7eb').lineWidth(0.4).stroke();
    y += 4;

    const truncar = (s: string, maxW: number): string => {
      const maxChars = Math.floor(maxW / 3.3);
      if (s.length <= maxChars) return s;
      return s.slice(0, maxChars - 1).trimEnd() + '…';
    };
    const fmtMonto = (v: Prisma.Decimal | null | undefined): string => {
      if (!v) return '—';
      return '$ ' + Number(v).toLocaleString('es-AR');
    };

    doc.font('Helvetica').fontSize(8).fillColor(TEXT);
    for (const e of empleados) {
      if (y > doc.page.height - 50) {
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 30 });
        y = 30;
        doc.font('Helvetica-Bold').fontSize(8).fillColor(PRIMARY);
        for (const c of columnas) {
          doc.text(c.label, c.x, y, { width: c.w, align: c.align ?? 'left', lineBreak: false });
        }
        y += 12;
        doc.moveTo(30, y).lineTo(doc.page.width - 30, y).strokeColor('#e5e7eb').lineWidth(0.4).stroke();
        y += 4;
        doc.font('Helvetica').fontSize(8).fillColor(TEXT);
      }
      const l = e.legajo;
      const sit = l?.situacionFiscal === 'BLANCO' ? 'Declarado' : 'No declarado';
      doc.fillColor(TEXT);
      doc.text(truncar(e.nombre, 195), 30, y, { width: 195, lineBreak: false });
      doc.fillColor(MUTED).text(e.cuitCuil ?? '—', 230, y, { width: 90, lineBreak: false });
      doc.text(l?.dni ?? '—', 325, y, { width: 65, lineBreak: false });
      doc.text(truncar(l?.empresa?.nombre ?? '—', 70), 395, y, { width: 70, lineBreak: false });
      doc.text(truncar(l?.categoria?.nombre ?? '—', 90), 470, y, { width: 90, lineBreak: false });
      doc.fillColor(TEXT).text(fmtMonto(l?.jornal), 565, y, { width: 70, align: 'right', lineBreak: false });
      doc.text(fmtMonto(l?.valorHoraExtra), 640, y, { width: 70, align: 'right', lineBreak: false });
      doc
        .fillColor(l?.situacionFiscal === 'BLANCO' ? '#047857' : MUTED)
        .text(sit, 715, y, { width: 90, lineBreak: false });
      y += 14;
    }

    doc.end();
  }

  /**
   * PDF ficha individual de un empleado. Datos personales + jornal actual
   * + historial de jornales + últimas liquidaciones + préstamos vigentes.
   * Reunión Dani 2/12.
   */
  async renderFichaPdf(id: string, out: Writable) {
    const emp = await this.prisma.beneficiario.findUnique({
      where: { id },
      include: {
        legajo: {
          include: {
            empresa: { select: { nombre: true } },
            categoria: { select: { codigo: true, nombre: true } },
            historialJornales: { orderBy: { vigenteDesde: 'desc' }, take: 20 },
            jornalesZona: { orderBy: { nombre: 'asc' } },
          },
        },
      },
    });
    if (!emp || emp.tipo !== TipoBeneficiario.EMPLEADO) {
      throw new NotFoundException('Empleado no encontrado');
    }

    const prestamos = await this.prisma.prestamoEmpleado.findMany({
      where: { beneficiarioId: id },
      orderBy: [{ estado: 'asc' }, { fecha: 'desc' }],
      take: 20,
    });
    const liqItems = await this.prisma.liquidacionItem.findMany({
      where: { beneficiarioId: id },
      include: {
        liquidacion: {
          select: {
            semanaInicio: true,
            semanaFin: true,
            estado: true,
            obra: { select: { nombre: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const logoPath = this.resolverLogoPath();
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    doc.pipe(out);

    const PRIMARY = '#4390B6';
    const TEXT = '#111827';
    const MUTED = '#6b7280';

    // Header
    if (logoPath) {
      try {
        doc.image(logoPath, 40, 32, { width: 30 });
      } catch {
        // ignorar
      }
    }
    doc.fontSize(16).fillColor(TEXT).text('Ficha de empleado', 80, 34);
    doc
      .fontSize(8)
      .fillColor(MUTED)
      .text(`Generada el ${new Date().toLocaleString('es-AR', { timeZone: ZONA_HORARIA })}`, 80, 54);
    doc.moveTo(40, 72).lineTo(doc.page.width - 40, 72).strokeColor(PRIMARY).lineWidth(1).stroke();

    // Nombre grande
    doc.fontSize(18).fillColor(PRIMARY).text(emp.nombre, 40, 85);

    const l = emp.legajo;
    const fmtFecha = (d: Date | null | undefined): string =>
      d ? formatearFechaContable(d) : '—';
    const fmtMonto = (v: Prisma.Decimal | null | undefined): string =>
      v ? '$ ' + Number(v).toLocaleString('es-AR') : '—';

    // Datos personales (2 columnas)
    const col1 = 40, col2 = 310;
    let y = 118;
    doc.fontSize(9);
    const campo = (x: number, yy: number, label: string, value: string) => {
      doc.fillColor(MUTED).text(label, x, yy);
      doc.fillColor(TEXT).text(value, x, yy + 11);
    };
    campo(col1, y, 'CUIT / CUIL', emp.cuitCuil ?? '—');
    campo(col2, y, 'DNI', l?.dni ?? '—');
    y += 32;
    campo(col1, y, 'Empresa', l?.empresa?.nombre ?? '—');
    campo(col2, y, 'Categoría', l?.categoria?.nombre ?? '—');
    y += 32;
    campo(col1, y, 'Fecha de ingreso', fmtFecha(l?.fechaIngreso));
    campo(col2, y, 'Fecha de nacimiento', fmtFecha(l?.fechaNacimiento));
    y += 32;
    campo(col1, y, 'Género', l?.genero ?? '—');
    campo(
      col2,
      y,
      'Situación fiscal',
      l?.situacionFiscal === 'BLANCO' ? 'Declarado' : 'No declarado',
    );
    y += 32;
    campo(col1, y, 'Jornal actual', fmtMonto(l?.jornal));
    campo(col2, y, 'Valor hora extra', fmtMonto(l?.valorHoraExtra));
    y += 40;

    // Historial de jornales
    doc
      .moveTo(40, y - 8)
      .lineTo(doc.page.width - 40, y - 8)
      .strokeColor('#e5e7eb')
      .stroke();
    doc.fontSize(11).fillColor(PRIMARY).text('Historial de jornales', 40, y);
    y += 18;
    if (!l?.historialJornales || l.historialJornales.length === 0) {
      doc.fontSize(9).fillColor(MUTED).text('Sin historial cargado.', 40, y);
      y += 16;
    } else {
      doc.fontSize(8).fillColor(MUTED);
      doc.text('Desde', 40, y);
      doc.text('Jornal', 150, y, { width: 100, align: 'right' });
      doc.text('Hora extra', 260, y, { width: 100, align: 'right' });
      doc.text('Motivo', 370, y);
      y += 12;
      doc.fillColor(TEXT).fontSize(8);
      for (const h of l.historialJornales) {
        if (y > doc.page.height - 60) {
          doc.addPage({ size: 'A4', margin: 40 });
          y = 40;
        }
        doc.text(fmtFecha(h.vigenteDesde), 40, y, { lineBreak: false });
        doc.text(fmtMonto(h.jornal), 150, y, { width: 100, align: 'right', lineBreak: false });
        doc.text(fmtMonto(h.valorHoraExtra), 260, y, { width: 100, align: 'right', lineBreak: false });
        doc.text(h.motivo ?? '—', 370, y, { width: 180, lineBreak: false });
        y += 13;
      }
    }

    // Préstamos vigentes
    y += 14;
    const prestVigentes = prestamos.filter((p) => p.estado === 'VIGENTE');
    doc.fontSize(11).fillColor(PRIMARY).text(`Préstamos (${prestVigentes.length} vigente${prestVigentes.length === 1 ? '' : 's'})`, 40, y);
    y += 18;
    if (prestamos.length === 0) {
      doc.fontSize(9).fillColor(MUTED).text('Sin préstamos.', 40, y);
      y += 16;
    } else {
      doc.fontSize(8).fillColor(MUTED);
      doc.text('Fecha', 40, y);
      doc.text('Monto original', 130, y, { width: 100, align: 'right' });
      doc.text('Saldo pendiente', 240, y, { width: 100, align: 'right' });
      doc.text('Estado', 360, y);
      y += 12;
      doc.fillColor(TEXT).fontSize(8);
      for (const p of prestamos) {
        if (y > doc.page.height - 60) {
          doc.addPage({ size: 'A4', margin: 40 });
          y = 40;
        }
        doc.text(fmtFecha(p.fecha), 40, y, { lineBreak: false });
        doc.text(fmtMonto(p.monto), 130, y, { width: 100, align: 'right', lineBreak: false });
        doc.text(fmtMonto(p.saldoPendiente), 240, y, { width: 100, align: 'right', lineBreak: false });
        doc.text(p.estado, 360, y, { lineBreak: false });
        y += 13;
      }
    }

    // Últimas liquidaciones
    y += 14;
    doc.fontSize(11).fillColor(PRIMARY).text(`Últimas liquidaciones (${liqItems.length})`, 40, y);
    y += 18;
    if (liqItems.length === 0) {
      doc.fontSize(9).fillColor(MUTED).text('Sin liquidaciones cargadas.', 40, y);
      y += 16;
    } else {
      doc.fontSize(8).fillColor(MUTED);
      doc.text('Semana', 40, y);
      doc.text('Obra', 180, y);
      doc.text('A pagar', 360, y, { width: 100, align: 'right' });
      doc.text('Estado', 470, y);
      y += 12;
      doc.fillColor(TEXT).fontSize(8);
      for (const it of liqItems) {
        if (y > doc.page.height - 60) {
          doc.addPage({ size: 'A4', margin: 40 });
          y = 40;
        }
        const semana = `${fmtFecha(it.liquidacion.semanaInicio)} - ${fmtFecha(it.liquidacion.semanaFin)}`;
        doc.text(semana, 40, y, { width: 140, lineBreak: false });
        doc.text(it.liquidacion.obra.nombre, 180, y, { width: 170, lineBreak: false });
        doc.text(fmtMonto(it.aPagar), 360, y, { width: 100, align: 'right', lineBreak: false });
        doc.text(it.liquidacion.estado, 470, y, { lineBreak: false });
        y += 13;
      }
    }

    doc.end();
  }

  private resolverLogoPath(): string | null {
    const candidatos = [
      path.resolve(process.cwd(), 'assets/brand/logo.png'),
      path.resolve(process.cwd(), '../assets/brand/logo.png'),
      path.resolve(__dirname, '../../../../../assets/brand/logo.png'),
    ];
    for (const p of candidatos) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  // ---------- helpers ----------

  private puedeVerSensibles(user: AuthenticatedUser): boolean {
    if (user.rol === 'ADMIN') return true;
    const key = keyPermiso('empleados', 'datos_sensibles');
    if (user.permisos.has(key)) return true;
    const rolSet = PERMISOS_POR_ROL[user.rol];
    return rolSet.has(key);
  }
}
