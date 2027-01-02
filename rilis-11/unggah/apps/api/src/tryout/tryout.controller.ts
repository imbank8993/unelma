import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '@acca-cbt/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Public } from '../auth/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { TryoutService } from './tryout.service';

@ApiTags('Try Out Akbar')
@Controller('tryout-akbar')
@UseGuards(JwtAuthGuard)
export class TryoutController {
  constructor(private readonly tryout: TryoutService) {}

  /** Dibaca beranda dan laman pendaftaran sebelum pengunjung masuk. */
  @Public()
  @Get('schedule')
  schedule() { return this.tryout.publicSchedule(); }

  @Get('me')
  mine(@CurrentUser() user: AuthUser) { return this.tryout.mine(user); }

  @Post('register')
  register(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.tryout.register(user, body);
  }

  @Get('admin/registrations')
  list(@CurrentUser() user: AuthUser) { return this.tryout.list(user); }

  @Put('admin/schedule')
  updateSchedule(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.tryout.updateSchedule(user, body);
  }
}
