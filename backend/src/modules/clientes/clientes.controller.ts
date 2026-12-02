import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ClientesService } from './clientes.service';
import { CreateClienteDto, FiltrosClienteDto, UpdateClienteDto } from './dto/clientes.dto';

@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientes: ClientesService) {}

  @Get()
  @RequirePermission('obras', 'ver')
  findAll(@Query() filtros: FiltrosClienteDto) {
    return this.clientes.findAll(filtros);
  }

  @Get(':id')
  @RequirePermission('obras', 'ver')
  findOne(@Param('id') id: string) {
    return this.clientes.findOne(id);
  }

  @Post()
  @RequirePermission('obras', 'crear')
  create(@Body() dto: CreateClienteDto, @CurrentUser() user: AuthenticatedUser) {
    return this.clientes.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermission('obras', 'editar')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateClienteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clientes.update(id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermission('obras', 'desactivar')
  desactivar(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.clientes.desactivar(id, user.id);
  }

  @Post(':id/activar')
  @RequirePermission('obras', 'editar')
  activar(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.clientes.activar(id, user.id);
  }
}
