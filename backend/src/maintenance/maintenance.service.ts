import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  MaintenanceNotice,
  MaintenanceNoticeDocument,
} from './schemas/maintenance-notice.schema';
import { UpdateMaintenanceDto } from './maintenance.dto';

export interface MaintenanceStatus {
  active: boolean;
  message: string;
  startsAt: Date | null;
  endsAt: Date | null;
  updatedAt: Date | null;
}

const NONE: MaintenanceStatus = {
  active: false,
  message: '',
  startsAt: null,
  endsAt: null,
  updatedAt: null,
};

@Injectable()
export class MaintenanceService {
  constructor(
    @InjectModel(MaintenanceNotice.name)
    private readonly model: Model<MaintenanceNoticeDocument>,
  ) {}

  async get(): Promise<MaintenanceStatus> {
    const doc = await this.model.findOne({ key: 'global' }).lean().exec();
    if (!doc) return NONE;
    // A notice with an end time switches itself off once it has passed, so a
    // deploy-triggered notice never needs a separate "turn off" step.
    const expired = !!doc.endsAt && doc.endsAt.getTime() < Date.now();
    return {
      active: !!doc.active && !expired,
      message: doc.message ?? '',
      startsAt: doc.startsAt ?? null,
      endsAt: doc.endsAt ?? null,
      updatedAt: (doc as unknown as { updatedAt?: Date }).updatedAt ?? null,
    };
  }

  /**
   * Called by the deploy workflow when a release is pushed: warn everyone
   * that the app restarts in `leadMinutes`, and expire the notice
   * `leadMinutes + windowMinutes` from now.
   */
  async announceDeploy(
    leadMinutes: number,
    windowMinutes: number,
    message?: string,
  ): Promise<MaintenanceStatus> {
    const now = Date.now();
    const startsAt = new Date(now + leadMinutes * 60_000);
    const endsAt = new Date(startsAt.getTime() + windowMinutes * 60_000);
    return this.set({
      active: true,
      message:
        message?.trim() ||
        `A new version of BetterYou goes live in about ${leadMinutes} minutes. ` +
          'Please finish and save what you are working on — the app will be ' +
          'unavailable for a few minutes while it updates, then reload by itself.',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    });
  }

  async set(dto: UpdateMaintenanceDto): Promise<MaintenanceStatus> {
    await this.model
      .updateOne(
        { key: 'global' },
        {
          $set: {
            active: dto.active,
            message: dto.message ?? '',
            startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
            endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
          },
        },
        { upsert: true },
      )
      .exec();
    return this.get();
  }
}
