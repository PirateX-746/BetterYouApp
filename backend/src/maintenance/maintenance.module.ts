import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  MaintenanceNotice,
  MaintenanceNoticeSchema,
} from './schemas/maintenance-notice.schema';
import { MaintenanceService } from './maintenance.service';
import {
  MaintenanceAdminController,
  MaintenanceController,
} from './maintenance.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MaintenanceNotice.name, schema: MaintenanceNoticeSchema },
    ]),
  ],
  controllers: [MaintenanceController, MaintenanceAdminController],
  providers: [MaintenanceService],
})
export class MaintenanceModule {}
