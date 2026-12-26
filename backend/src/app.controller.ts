import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/jwt-auth.guard.js';
import { AppService } from './app.service.js';

@Controller('api')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get('health')
  getHealth() {
    return this.appService.getHealth();
  }
}
