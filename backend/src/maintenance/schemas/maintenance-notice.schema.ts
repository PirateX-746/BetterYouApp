import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * The platform-wide maintenance notice (a single document, key "global").
 * Set from the super admin console before a deploy; the practice portal
 * shows it as a pop-up, then a banner, until it is switched off.
 */
@Schema({ collection: 'maintenancenotices', timestamps: true })
export class MaintenanceNotice {
  @Prop({ required: true, unique: true, default: 'global' })
  key: string;

  @Prop({ default: false })
  active: boolean;

  /** Shown to practitioners. Plain text. */
  @Prop({ default: '' })
  message: string;

  /** When the break starts / is expected to end (optional, for display). */
  @Prop({ type: Date, default: null })
  startsAt: Date | null;

  @Prop({ type: Date, default: null })
  endsAt: Date | null;
}

export type MaintenanceNoticeDocument = HydratedDocument<MaintenanceNotice>;
export const MaintenanceNoticeSchema =
  SchemaFactory.createForClass(MaintenanceNotice);
