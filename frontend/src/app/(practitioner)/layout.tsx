"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import PractitionerSidebar from "@/components/containers/layout/PractitionerSidebar";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import PractitionerTopbar from "@/components/containers/layout/PractitionerTopbar";
import { PractitionerUnreadProvider } from "@/contexts/PractitionerUnreadContext";
import { PortalLockProvider, usePortalLock } from "@/contexts/PortalLockContext";
import { PractitionerChatProvider, usePractitionerChat } from "@/contexts/PractitionerChatContext";
import { PractitionerNotificationsProvider } from "@/contexts/PractitionerNotificationsContext";
import { PractitionerBreadcrumbProvider } from "@/contexts/PractitionerBreadcrumbContext";
import { SupportInboxProvider } from "@/contexts/SupportInboxContext";
import { SupportLiveToaster } from "@/components/containers/support/SupportLiveToaster";
import HelpAssistant from "@/components/containers/help/HelpAssistant";
import MaintenanceNotice from "@/components/common/MaintenanceNotice";
import ServerUpdatingOverlay from "@/components/common/ServerUpdatingOverlay";
import { useLogout } from "@/hooks/useLogout";
import { Lock } from "lucide-react";
import { BrandLogo } from "@/components/common/BrandLogo";

const MAX_PIN_ATTEMPTS = 3;

type PinMode = "enter" | "set" | "confirm";

function PinBoxes({
  value,
  onChange,
  onKeyDown,
  inputRefs,
  autoFocus,
}: {
  value: string[];
  onChange: (index: number, val: string) => void;
  onKeyDown: (index: number, e: React.KeyboardEvent<HTMLInputElement>) => void;
  inputRefs: React.MutableRefObject<(HTMLInputElement | null)[]>;
  autoFocus?: boolean;
}) {
  return (
    <div className="flex justify-center gap-3">
      {value.map((d, i) => (
        <input
          key={i}
          ref={(el) => { inputRefs.current[i] = el; }}
          type="password"
          inputMode="numeric"
          maxLength={1}
          value={d}
          autoFocus={autoFocus && i === 0}
          onChange={(e) => onChange(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          className="w-12 h-14 text-center text-xl font-semibold rounded-xl border-2 outline-none transition bg-bg-page text-text-primary border-border focus:border-primary caret-transparent"
        />
      ))}
    </div>
  );
}

function LockOverlay() {
  const { unlock } = usePortalLock();
  const { handleLogout } = useLogout();

  const storedPin =
    typeof window !== "undefined" ? localStorage.getItem("portalPin") : null;

  const [mode, setMode] = useState<PinMode>(storedPin ? "enter" : "set");
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [pendingPin, setPendingPin] = useState("");
  const [error, setError] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([null, null, null, null]);

  // Every step starts with empty boxes; `message` explains why we got here.
  const changeMode = (next: PinMode, message = "") => {
    setMode(next);
    setDigits(["", "", "", ""]);
    setError(message);
  };

  useEffect(() => {
    const t = setTimeout(() => inputRefs.current[0]?.focus(), 60);
    return () => clearTimeout(t);
  }, [mode]);

  const handleComplete = (pin: string) => {
    if (mode === "enter") {
      const stored = localStorage.getItem("portalPin");
      if (pin === stored) {
        setAttempts(0);
        unlock();
      } else {
        const nextAttempts = attempts + 1;
        setAttempts(nextAttempts);
        setDigits(["", "", "", ""]);

        if (nextAttempts >= MAX_PIN_ATTEMPTS) {
          setError("Too many incorrect attempts. Logging out…");
          setLoggingOut(true);
          setTimeout(() => handleLogout(), 1000);
          return;
        }

        const remaining = MAX_PIN_ATTEMPTS - nextAttempts;
        setError(`Incorrect PIN. ${remaining} attempt${remaining === 1 ? "" : "s"} left.`);
        setTimeout(() => inputRefs.current[0]?.focus(), 60);
      }
    } else if (mode === "set") {
      setPendingPin(pin);
      changeMode("confirm");
    } else {
      if (pin === pendingPin) {
        localStorage.setItem("portalPin", pin);
        unlock();
      } else {
        setPendingPin("");
        changeMode("set", "PINs don't match. Try again.");
      }
    }
  };

  const handleChange = (index: number, raw: string) => {
    const val = raw.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = val;
    setDigits(next);
    if (val && index < 3) inputRefs.current[index + 1]?.focus();
    if (next.every((d) => d !== "")) handleComplete(next.join(""));
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && digits[index] === "" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const titles: Record<PinMode, string> = {
    enter: "Portal Locked",
    set: "Set Your PIN",
    confirm: "Confirm PIN",
  };
  const subtitles: Record<PinMode, string> = {
    enter: "Enter your 4-digit PIN to continue",
    set: "Choose a 4-digit PIN for quick access",
    confirm: "Re-enter the PIN to confirm",
  };

  return (
    <div className="fixed inset-0 z-50 bg-bg-page flex flex-col items-center justify-center p-4">
      <BrandLogo size="md" className="mb-8" />

      <div className="w-full max-w-xs bg-bg-card border border-border rounded-2xl p-8 shadow-xl space-y-6">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10 mb-4">
            <Lock size={24} className="text-primary" />
          </div>
          <h2 className="text-lg font-semibold text-text-primary">{titles[mode]}</h2>
          <p className="text-sm text-text-secondary mt-1">{subtitles[mode]}</p>
        </div>

        <div className="space-y-3">
          <fieldset disabled={loggingOut} className="space-y-3">
            <PinBoxes
              value={digits}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              inputRefs={inputRefs}
              autoFocus
            />
          </fieldset>
          {error && <p className="text-sm text-danger-strong text-center">{error}</p>}
        </div>

        {mode === "enter" && (
          <p className="w-full text-xs text-text-secondary text-center">
            Forgot your PIN? Reset it from Settings → Security after signing back in.
          </p>
        )}
      </div>
    </div>
  );
}

function PractitionerLayoutInner({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [collapsed] = useSidebarCollapsed();
  const pathname = usePathname();
  const { isLocked } = usePortalLock();
  const { chatOpen } = usePractitionerChat();
  const isMessages = pathname === "/messages";

  // On mobile, when chat is open: no topbar/bottom-nav offset. On desktop always pt-topbar.
  // topbar/bottomnav spacing includes the device safe areas (tailwind.config.ts).
  const mainClass = isMessages
    ? chatOpen
      ? "flex-1 min-h-0 flex flex-col overflow-hidden md:pt-topbar"
      : "flex-1 min-h-0 flex flex-col overflow-hidden pt-topbar pb-bottomnav lg:pb-safe-b"
    : "flex-1 min-h-0 pt-topbar pb-bottomnav lg:pb-safe-b overflow-y-auto overflow-x-hidden";

  return (
    <>
      <PractitionerSidebar open={open} setOpen={setOpen} />

      <div className={`${collapsed ? "lg:ml-[72px]" : "lg:ml-64"} transition-[margin] duration-300 ease-apple motion-reduce:transition-none h-[100dvh] bg-bg-page flex flex-col overflow-hidden`}>
        <PractitionerTopbar onToggle={() => setOpen((o) => !o)} />

        <main className={mainClass}>
          {/* Planned-maintenance pop-up, then a banner at the top of the page. */}
          {!isLocked && <MaintenanceNotice />}
          {isMessages ? (
            children
          ) : (
            <div className="p-4 md:p-6 w-full">{children}</div>
          )}
        </main>
      </div>

      {/* Mounted here so it stays open, with its conversation, across pages. */}
      {!isLocked && <HelpAssistant />}

      {isLocked && <LockOverlay />}

      {/* The "updating" screen while the server is down mid-deploy. */}
      <ServerUpdatingOverlay />
    </>
  );
}

export default function PractitionerLayout({ children }: { children: ReactNode }) {
  return (
    <PortalLockProvider>
      <PractitionerChatProvider>
        <PractitionerUnreadProvider>
          <PractitionerNotificationsProvider>
            <PractitionerBreadcrumbProvider>
              <SupportInboxProvider side="requester">
                <SupportLiveToaster side="requester" />
                <PractitionerLayoutInner>{children}</PractitionerLayoutInner>
              </SupportInboxProvider>
            </PractitionerBreadcrumbProvider>
          </PractitionerNotificationsProvider>
        </PractitionerUnreadProvider>
      </PractitionerChatProvider>
    </PortalLockProvider>
  );
}
