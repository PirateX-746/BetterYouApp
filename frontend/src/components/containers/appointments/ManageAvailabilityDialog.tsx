"use client";

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2, Loader2, CalendarOff } from "lucide-react";
import { api, apiErrorMessage } from "@/lib/api";
import { toast } from "sonner";
import { blockSlotSchema, type BlockSlotValues } from "@/schemas/availability.schema";
import { BlockedSlot } from "./types";
import { Modal } from "@/components/common/Modal";

type Props = {
  open: boolean;
  practitionerId: string;
  onClose: () => void;
  onRefresh: () => void;
};

const fieldCls =
  "w-full px-3.5 py-2.5 text-sm bg-bg-page border border-border rounded-xl text-text-primary placeholder:text-text-disabled focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition";

export default function ManageAvailabilityDialog({
  open,
  practitionerId,
  onClose,
  onRefresh,
}: Props) {
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<BlockSlotValues>({
    resolver: zodResolver(blockSlotSchema),
    defaultValues: { blockType: "slot" },
  });

  const blockType = useWatch({ control, name: "blockType" });

  const fetchBlockedSlots = async () => {
    try {
      const res = await api.get(`/availability/${practitionerId}`);
      setBlockedSlots(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error("Failed to load blocked slots");
    }
  };

  useEffect(() => {
    if (open) fetchBlockedSlots();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleBlock = handleSubmit(async (data: BlockSlotValues) => {
    try {
      await api.post("/availability", {
        practitionerId,
        blockType: data.blockType,
        date: data.date,
        startTime: data.blockType === "slot" ? data.startTime : null,
        endTime:   data.blockType === "slot" ? data.endTime   : null,
        reason:    data.reason || undefined,
      });
      toast.success("Slot blocked");
      reset({ blockType: "slot" });
      await fetchBlockedSlots();
      onRefresh();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to block slot"));
    }
  });

  const removeBlock = async (id: string) => {
    setRemoving(id);
    try {
      await api.delete(`/availability/${id}`);
      toast.success("Block removed");
      await fetchBlockedSlots();
      onRefresh();
    } catch {
      toast.error("Failed to remove block");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage Availability"
      subtitle="Block times you're unavailable"
    >
          {/* Add block form */}
          <div data-help="availability-form" className="bg-bg-hover border border-border rounded-2xl p-4 space-y-3">
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wide">
              Add Block
            </h3>

            {/* Block type */}
            <select className={fieldCls} {...register("blockType")}>
              <option value="slot">Specific Time Slot</option>
              <option value="day">Entire Day</option>
            </select>

            {/* Date */}
            <div>
              <input type="date" className={fieldCls} {...register("date")} />
              {errors.date && <p className="text-xs text-danger-strong mt-1">{errors.date.message}</p>}
            </div>

            {/* Start / End time — only for slot */}
            {blockType === "slot" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-text-secondary">Start time</label>
                  <input type="time" className={fieldCls} {...register("startTime")} />
                  {errors.startTime && <p className="text-xs text-danger-strong mt-1">{errors.startTime.message}</p>}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-text-secondary">End time</label>
                  <input type="time" className={fieldCls} {...register("endTime")} />
                  {errors.endTime && <p className="text-xs text-danger-strong mt-1">{errors.endTime.message}</p>}
                </div>
              </div>
            )}

            {/* Reason */}
            <input
              type="text"
              className={fieldCls}
              placeholder="Reason (optional)"
              {...register("reason")}
            />

            <button
              data-help="availability-add-btn"
              onClick={handleBlock}
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-primary text-white text-sm font-medium rounded-xl hover:bg-primary-hover transition disabled:opacity-50"
            >
              {isSubmitting && <Loader2 size={14} className="animate-spin" />}
              {isSubmitting ? "Blocking…" : "Block Time"}
            </button>
          </div>

          {/* Active blocks list */}
          <div>
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wide mb-3">
              Active Blocks
            </h3>

            {blockedSlots.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 gap-2 text-text-disabled">
                <CalendarOff size={28} />
                <p className="text-sm">No blocked slots</p>
              </div>
            ) : (
              <div className="space-y-2">
                {blockedSlots.map((slot) => (
                  <div
                    key={slot._id}
                    className="flex items-center justify-between gap-3 bg-bg-page border border-border rounded-xl px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text-primary">
                        {slot.blockType === "day"
                          ? `All day — ${slot.date}`
                          : `${slot.date} · ${slot.startTime} – ${slot.endTime}`}
                      </p>
                      {slot.reason && (
                        <p className="text-xs text-text-secondary mt-0.5 truncate">
                          {slot.reason}
                        </p>
                      )}
                    </div>

                    <span className="text-xs px-2 py-0.5 rounded-full bg-danger/10 text-danger-strong font-medium shrink-0">
                      Blocked
                    </span>

                    <button
                      onClick={() => removeBlock(slot._id)}
                      disabled={removing === slot._id}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-text-disabled hover:text-danger-strong hover:bg-danger/10 transition shrink-0 disabled:opacity-40"
                      aria-label="Remove block"
                    >
                      {removing === slot._id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Trash2 size={13} />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
    </Modal>
  );
}
