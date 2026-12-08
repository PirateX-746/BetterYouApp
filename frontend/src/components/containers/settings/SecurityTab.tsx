"use client";

import { useState } from "react";
import { useClientValue } from "@/hooks/useClientValue";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound, Loader2, Save } from "lucide-react";
import { changePassword } from "@/lib/auth";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { changePasswordSchema, type ChangePasswordValues } from "@/schemas/settings.schema";

const fieldCls =
  "h-10 bg-bg-page border-border focus:border-primary focus:ring-primary/20 rounded-xl";

export default function SecurityTab() {
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const storedPin = useClientValue(() => localStorage.getItem("portalPin") !== null, false);
  const [pinCleared, setPinCleared] = useState(false);
  const hasPortalPin = storedPin && !pinCleared;
  const [resetPinOpen, setResetPinOpen] = useState(false);

  const handleResetPin = () => {
    localStorage.removeItem("portalPin");
    setPinCleared(true);
    setResetPinOpen(false);
    toast.success("Portal PIN reset — you'll be asked to set a new one next time you lock the portal");
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = async (data: ChangePasswordValues) => {
    try {
      await changePassword({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });
      toast.success("Password updated");
      reset();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? "Failed to update password");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-text-primary">Security</h2>
        <p className="text-sm text-text-secondary mt-0.5">
          Manage your password and security preferences
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" data-help="change-password-form">
        {/* Current password */}
        <div className="space-y-1.5">
          <Label>Current Password</Label>
          <div className="relative">
            <Input
              type={showCurrent ? "text" : "password"}
              placeholder="Enter current password"
              className={`${fieldCls} pr-10`}
              {...register("currentPassword")}
            />
            <button type="button" tabIndex={-1} onClick={() => setShowCurrent((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-text-disabled hover:text-text-secondary">
              {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {errors.currentPassword && (
            <p className="text-xs text-danger-strong">{errors.currentPassword.message}</p>
          )}
        </div>

        {/* New + confirm row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>New Password</Label>
            <div className="relative">
              <Input
                type={showNew ? "text" : "password"}
                placeholder="New password"
                className={`${fieldCls} pr-10`}
                {...register("newPassword")}
              />
              <button type="button" tabIndex={-1} onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-disabled hover:text-text-secondary">
                {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {errors.newPassword && (
              <p className="text-xs text-danger-strong">{errors.newPassword.message}</p>
            )}
            <p className="text-xs text-text-disabled">Min 8 chars, 1 uppercase, 1 number, 1 special (!@#$%^&amp;*)</p>
          </div>

          <div className="space-y-1.5">
            <Label>Confirm Password</Label>
            <div className="relative">
              <Input
                type={showConfirm ? "text" : "password"}
                placeholder="Re-enter new password"
                className={`${fieldCls} pr-10`}
                {...register("confirmPassword")}
              />
              <button type="button" tabIndex={-1} onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-disabled hover:text-text-secondary">
                {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="text-xs text-danger-strong">{errors.confirmPassword.message}</p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => reset()} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting} data-help="change-password-btn">
            {isSubmitting ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Save size={14} className="mr-1.5" />}
            {isSubmitting ? "Updating…" : "Update Password"}
          </Button>
        </div>
      </form>

      {/* Portal lock PIN */}
      <div className="pt-6 border-t border-border-light">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <KeyRound size={16} className="text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-text-primary">Portal Lock PIN</p>
              <p className="text-xs text-text-secondary mt-0.5 max-w-sm">
                {hasPortalPin
                  ? "Your 4-digit PIN is used to lock and unlock this portal on this device."
                  : "No PIN is set on this device yet — you'll be asked to create one next time you lock the portal."}
              </p>
            </div>
          </div>
          {hasPortalPin && (
            <Button type="button" variant="outline" onClick={() => setResetPinOpen(true)} data-help="reset-pin-btn">
              Reset PIN
            </Button>
          )}
        </div>
      </div>

      <Dialog open={resetPinOpen} onOpenChange={setResetPinOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset portal PIN?</DialogTitle>
            <DialogDescription>
              This clears your current PIN on this device. You&apos;ll be asked to set a new one the next time you lock the portal.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetPinOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleResetPin}>
              Reset PIN
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
