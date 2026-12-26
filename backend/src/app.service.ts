import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHealth() {
    return {
      status: 'ok',
      service: 'fleetpulse-backend',
      region: 'ap-southeast-2',
      timestamp: new Date().toISOString(),
    };
  }
}
