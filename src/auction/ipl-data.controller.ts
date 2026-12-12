import { Controller, Get } from '@nestjs/common';
import { IplDataService } from './ipl-data.service';

@Controller('auction-data')
export class IplDataController {
  constructor(private readonly iplData: IplDataService) {}

  @Get('teams')
  async listTeams() {
    return { teams: await this.iplData.listFranchises() };
  }
}
