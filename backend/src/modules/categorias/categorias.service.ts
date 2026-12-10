import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type {
  CreateAliasDto,
  CreateCategoriaDto,
  FiltrosCategoriaDto,
  UpdateCategoriaDto,
} from './dto/categorias.dto';

@Injectable()
export class CategoriasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditoriaService,
  ) {}

  findAll(filtros: FiltrosCategoriaDto = {}) {
    const where: Prisma.CategoriaGastoWhereInput = {};
    if (filtros.soloActivas) where.activo = true;
    if (filtros.tipo) where.tipo = filtros.tipo;
    if (filtros.vinculadaVehiculo !== undefined) {
      where.vinculadaVehiculo = filtros.vinculadaVehiculo;
    }
    // Filtros jerárquicos:
    // - parentId explícito: solo esas subcategorías
    // - soloRaices: solo categorías raíz (parentId=null) con hijos incluidos
    if (filtros.parentId) {
      where.parentId = filtros.parentId;
    } else if (filtros.soloRaices) {
      where.parentId = null;
    }
    return this.prisma.categoriaGasto.findMany({
      where,
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      include: {
        subcategorias: {
          where: filtros.soloActivas ? { activo: true } : undefined,
          orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
        },
        aliases: true,
      },
    });
  }

  async findOne(id: string) {
    const cat = await this.prisma.categoriaGasto.findUnique({
      where: { id },
      include: { subcategorias: true, aliases: true, parent: true },
    });
    if (!cat) throw new NotFoundException('Categoría no encontrada');
    return cat;
  }

  async create(dto: CreateCategoriaDto, userId: string) {
    // D10 (acta 2026-12-10): si no viene código, lo deriva del nombre. Si ya
    // existe, agrega sufijo numérico (FLETE, FLETE_2, FLETE_3…). Al cliente
    // no se le pide ni se le muestra en el form.
    const codigo = dto.codigo ?? (await this.generarCodigoDesdeNombre(dto.nombre));

    try {
      const creada = await this.prisma.categoriaGasto.create({
        data: { ...dto, codigo, createdById: userId, updatedById: userId },
      });
      void this.audit.registrar({
        usuarioId: userId,
        accion: 'CREAR',
        entidad: 'CategoriaGasto',
        entidadId: creada.id,
        despues: creada as unknown,
      });
      return creada;
    } catch (e) {
      // Si el caller mandó código y chocó, devolver mensaje legible.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException(
          `Ya existe una categoría con código "${codigo}". Elegí otro nombre o pedí reactivar la existente.`,
        );
      }
      throw e;
    }
  }

  /**
   * Convierte un nombre en un código único: mayúsculas, solo [A-Z0-9_],
   * truncado a 50 chars. Si ya existe, agrega sufijo numérico (_2, _3…).
   */
  private async generarCodigoDesdeNombre(nombre: string): Promise<string> {
    const base = nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // saca acentos
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_') // todo lo no-alfanumérico → _
      .replace(/^_+|_+$/g, '') // trim de _ al borde
      .slice(0, 50) || 'CAT';

    // Buscar el próximo sufijo libre.
    let candidato = base;
    let n = 1;
    while (true) {
      const existe = await this.prisma.categoriaGasto.findUnique({
        where: { codigo: candidato },
        select: { id: true },
      });
      if (!existe) return candidato;
      n++;
      const sufijo = `_${n}`;
      candidato = `${base.slice(0, 50 - sufijo.length)}${sufijo}`;
    }
  }

  async update(id: string, dto: UpdateCategoriaDto, userId: string) {
    const antes = await this.findOne(id);
    const despues = await this.prisma.categoriaGasto.update({
      where: { id },
      data: { ...dto, updatedById: userId },
    });
    void this.audit.registrar({
      usuarioId: userId,
      accion: 'ACTUALIZAR',
      entidad: 'CategoriaGasto',
      entidadId: id,
      antes: antes as unknown,
      despues: despues as unknown,
    });
    return despues;
  }

  async desactivar(id: string, userId: string) {
    const actual = await this.findOne(id);
    if (!actual.activo) return actual;
    return this.prisma.categoriaGasto.update({
      where: { id },
      data: { activo: false, updatedById: userId },
    });
  }

  // --- ConceptoAlias ---

  async createAlias(dto: CreateAliasDto) {
    // valida que exista la categoría
    await this.findOne(dto.categoriaId);
    return this.prisma.conceptoAlias.create({ data: dto });
  }

  async deleteAlias(id: string) {
    await this.prisma.conceptoAlias.delete({ where: { id } });
    return { ok: true };
  }

  /** Busca una categoría por alias exacto (case-insensitive). Usa la migración. */
  async resolverPorAlias(texto: string) {
    const alias = await this.prisma.conceptoAlias.findFirst({
      where: { texto: { equals: texto.trim(), mode: 'insensitive' } },
      include: { categoria: true },
    });
    return alias?.categoria ?? null;
  }
}
