import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { EmpleadosService } from './empleados.service';
import {
  ActualizarJornalDto,
  ConfigurarHoraExtraDto,
  CreateEmpleadoDto,
  FiltrosEmpleadoDto,
  UpdateEmpleadoDto,
} from './dto/empleados.dto';

@Controller('empleados')
export class EmpleadosController {
  constructor(private readonly empleados: EmpleadosService) {}

  @Get()
  @RequirePermission('empleados', 'ver')
  findAll(@Query() filtros: FiltrosEmpleadoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.empleados.findAll(filtros, user);
  }

  /** PDF de la nómina. `ids` es coma-separado opcional: si falta, todos activos. */
  @Get('pdf')
  @Header('Content-Type', 'application/pdf')
  @RequirePermission('empleados', 'ver')
  async pdfNomina(@Query('ids') ids: string | undefined, @Res() res: Response) {
    const idsArr = ids
      ? ids.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    res.setHeader(
      'Content-Disposition',
      `inline; filename="nomina-${new Date().toISOString().slice(0, 10)}.pdf"`,
    );
    await this.empleados.renderNominaPdf(idsArr, res);
  }

  @Get(':id/pdf-ficha')
  @Header('Content-Type', 'application/pdf')
  @RequirePermission('empleados', 'ver')
  async pdfFicha(@Param('id') id: string, @Res() res: Response) {
    res.setHeader(
      'Content-Disposition',
      `inline; filename="empleado-${id}.pdf"`,
    );
    await this.empleados.renderFichaPdf(id, res);
  }

  @Get(':id')
  @RequirePermission('empleados', 'ver')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.empleados.findOne(id, user);
  }

  @Get(':id/liquidaciones')
  @RequirePermission('liquidaciones', 'ver')
  liquidacionesDe(@Param('id') id: string) {
    return this.empleados.liquidacionesDe(id);
  }

  @Get(':id/prestamos')
  @RequirePermission('empleados', 'ver')
  prestamosDe(@Param('id') id: string) {
    return this.empleados.prestamosDe(id);
  }

  @Get(':id/jornales')
  @RequirePermission('empleados', 'datos_sensibles')
  historialJornales(@Param('id') id: string) {
    return this.empleados.historialJornales(id);
  }

  @Post()
  @RequirePermission('empleados', 'crear')
  create(@Body() dto: CreateEmpleadoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.empleados.create(dto, user.id);
  }

  /** Carga los empleados del Excel inicial del cliente. Idempotente. */
  @Post('cargar-iniciales')
  @RequirePermission('empleados', 'crear')
  cargarIniciales(@CurrentUser() user: AuthenticatedUser) {
    return this.empleados.cargarIniciales(user.id);
  }

  @Patch(':id')
  @RequirePermission('empleados', 'editar')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateEmpleadoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.empleados.update(id, dto, user.id);
  }

  @Put(':id/jornal')
  @RequirePermission('empleados', 'datos_sensibles')
  actualizarJornal(
    @Param('id') id: string,
    @Body() dto: ActualizarJornalDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.empleados.actualizarJornal(id, dto, user.id);
  }

  /**
   * Setea valor hora extra manual o vuelve al automático (jornal/8).
   * Body: `{ valorHoraExtra: number | null }`.
   */
  @Put(':id/hora-extra')
  @RequirePermission('empleados', 'datos_sensibles')
  configurarHoraExtra(
    @Param('id') id: string,
    @Body() dto: ConfigurarHoraExtraDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.empleados.configurarHoraExtra(id, dto.valorHoraExtra, user.id);
  }

  // ===== Jornales por zona (reunión Marcelo 2026-12-17) =====

  @Get(':id/jornales-zona')
  @RequirePermission('empleados', 'ver')
  listarJornalesZona(@Param('id') id: string) {
    return this.empleados.listarJornalesZona(id);
  }

  @Post(':id/jornales-zona')
  @RequirePermission('empleados', 'datos_sensibles')
  crearJornalZona(
    @Param('id') id: string,
    @Body() body: { nombre: string; monto: number; valorHoraExtra?: number },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.empleados.crearJornalZona(id, body, user.id);
  }

  @Put(':id/jornales-zona/:zonaId')
  @RequirePermission('empleados', 'datos_sensibles')
  actualizarJornalZona(
    @Param('id') id: string,
    @Param('zonaId') zonaId: string,
    @Body()
    body: { nombre?: string; monto?: number; valorHoraExtra?: number | null },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.empleados.actualizarJornalZona(id, zonaId, body, user.id);
  }

  @Delete(':id/jornales-zona/:zonaId')
  @RequirePermission('empleados', 'datos_sensibles')
  eliminarJornalZona(
    @Param('id') id: string,
    @Param('zonaId') zonaId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.empleados.eliminarJornalZona(id, zonaId, user.id);
  }

  @Delete(':id')
  @RequirePermission('empleados', 'desactivar')
  desactivar(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.empleados.desactivar(id, user.id);
  }
}
