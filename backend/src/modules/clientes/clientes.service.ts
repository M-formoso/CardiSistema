import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { CreateClienteDto, FiltrosClienteDto, UpdateClienteDto } from './dto/clientes.dto';

@Injectable()
export class ClientesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditoriaService,
  ) {}

  findAll(filtros: FiltrosClienteDto) {
    const where: Prisma.ClienteWhereInput = {};
    if (filtros.activo !== undefined) where.activo = filtros.activo;
    if (filtros.q) where.nombre = { contains: filtros.q, mode: 'insensitive' };
    return this.prisma.cliente.findMany({
      where,
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
      include: {
        _count: { select: { obras: true } },
      },
    });
  }

  async findOne(id: string) {
    const cliente = await this.prisma.cliente.findUnique({
      where: { id },
      include: {
        obras: {
          where: { activo: true },
          select: { id: true, nombre: true, tipo: true, estado: true },
          orderBy: { nombre: 'asc' },
        },
      },
    });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');
    return cliente;
  }

  async create(dto: CreateClienteDto, userId: string) {
    const creado = await this.prisma.cliente.create({
      data: {
        nombre: dto.nombre,
        cuitCuil: dto.cuitCuil,
        contacto: dto.contacto,
        observaciones: dto.observaciones,
        createdById: userId,
        updatedById: userId,
      },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'CREAR',
      entidad: 'Cliente',
      entidadId: creado.id,
      despues: creado as unknown,
    });
    return creado;
  }

  async update(id: string, dto: UpdateClienteDto, userId: string) {
    const antes = await this.findOne(id);
    const despues = await this.prisma.cliente.update({
      where: { id },
      data: { ...dto, updatedById: userId },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'Cliente',
      entidadId: id,
      antes: antes as unknown,
      despues: despues as unknown,
    });
    return despues;
  }

  async desactivar(id: string, userId: string) {
    const antes = await this.findOne(id);
    if (!antes.activo) return antes;
    const despues = await this.prisma.cliente.update({
      where: { id },
      data: { activo: false, updatedById: userId },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'Cliente',
      entidadId: id,
      antes: antes as unknown,
      despues: despues as unknown,
      observacion: 'Desactivación',
    });
    return despues;
  }

  async activar(id: string, userId: string) {
    const antes = await this.findOne(id);
    if (antes.activo) return antes;
    const despues = await this.prisma.cliente.update({
      where: { id },
      data: { activo: true, updatedById: userId },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'Cliente',
      entidadId: id,
      antes: antes as unknown,
      despues: despues as unknown,
      observacion: 'Reactivación',
    });
    return despues;
  }
}
