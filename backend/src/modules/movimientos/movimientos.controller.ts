import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { MovimientosService } from './movimientos.service';
import {
  AnularMovimientoDto,
  CambioMonedaDto,
  CrearEgresoDto,
  CrearIngresoDto,
  EditarMovimientoDto,
  FiltrosMovimientoDto,
  TransferirDto,
} from './dto/movimientos.dto';

@Controller('movimientos')
export class MovimientosController {
  constructor(private readonly mov: MovimientosService) {}

  @Get()
  @RequirePermission('movimientos', 'ver')
  findAll(@Query() filtros: FiltrosMovimientoDto) {
    return this.mov.findAll(filtros);
  }

  // B5/B6 (acta 2026-12-10) — papelera + solicitud de anulación.
  // El orden importa: estos endpoints van antes de `GET /:id` para que
  // "papelera" no caiga en el parámetro dinámico.

  @Get('papelera')
  @RequirePermission('movimientos', 'eliminar')
  papelera() {
    return this.mov.listarPapelera();
  }

  @Post('papelera/:id/restaurar')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('movimientos', 'eliminar')
  restaurar(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.mov.restaurar(id, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('movimientos', 'eliminar')
  eliminar(
    @Param('id') id: string,
    @Body() body: { motivo?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mov.eliminar(id, user.id, body?.motivo);
  }

  @Post(':id/solicitar-anulacion')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('movimientos', 'solicitar_anulacion')
  solicitarAnulacion(
    @Param('id') id: string,
    @Body() body: { motivo: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mov.solicitarAnulacion(id, user.id, body?.motivo ?? 'Sin motivo');
  }

  /**
   * PDF con logo de los movimientos filtrados (reunión 18/11). Para que Dani
   * lo imprima y haga anotaciones a mano. Respeta todos los filtros activos:
   * caja, tipo, obra, categoría, beneficiario, estado, fechas, texto.
   */
  @Get('pdf')
  @Header('Content-Type', 'application/pdf')
  @RequirePermission('movimientos', 'ver')
  async pdf(@Query() filtros: FiltrosMovimientoDto, @Res() res: Response) {
    res.setHeader(
      'Content-Disposition',
      `inline; filename="movimientos-${new Date().toISOString().slice(0, 10)}.pdf"`,
    );
    await this.mov.renderListadoPdf(filtros, res);
  }

  /**
   * PDF de un movimiento individual (detalle imprimible con logo).
   * Se abre desde el modal "Detalle del movimiento".
   */
  @Get(':id/pdf')
  @Header('Content-Type', 'application/pdf')
  @RequirePermission('movimientos', 'ver')
  async detallePdf(@Param('id') id: string, @Res() res: Response) {
    res.setHeader(
      'Content-Disposition',
      `inline; filename="movimiento-${id.slice(0, 8)}.pdf"`,
    );
    await this.mov.renderDetallePdf(id, res);
  }

  @Get(':id')
  @RequirePermission('movimientos', 'ver')
  findOne(@Param('id') id: string) {
    return this.mov.findOne(id);
  }

  @Post('egresos')
  @RequirePermission('movimientos', 'crear')
  crearEgreso(@Body() dto: CrearEgresoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.mov.crearEgreso(dto, user.id);
  }

  @Post('ingresos')
  @RequirePermission('movimientos', 'crear')
  crearIngreso(@Body() dto: CrearIngresoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.mov.crearIngreso(dto, user.id);
  }

  @Post('transferencias')
  @RequirePermission('movimientos', 'crear')
  transferir(@Body() dto: TransferirDto, @CurrentUser() user: AuthenticatedUser) {
    return this.mov.transferir(dto, user.id);
  }

  @Post('cambio-moneda')
  @RequirePermission('movimientos', 'crear')
  cambio(@Body() dto: CambioMonedaDto, @CurrentUser() user: AuthenticatedUser) {
    return this.mov.cambioMoneda(dto, user.id);
  }

  @Post(':id/anular')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('movimientos', 'anular')
  anular(
    @Param('id') id: string,
    @Body() dto: AnularMovimientoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mov.anular(id, dto, user.id);
  }

  @Patch(':id')
  @RequirePermission('movimientos', 'editar')
  editar(
    @Param('id') id: string,
    @Body() dto: EditarMovimientoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mov.editar(id, dto, user.id);
  }
}
