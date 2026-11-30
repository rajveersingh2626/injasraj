'use client';

import React, { useState } from 'react';
import { Mic, Video, AlertTriangle, CheckCircle2, X } from 'lucide-react';

export interface DevicePermissionsStatus {
  micDenied: boolean;
  cameraDenied: boolean;
}

export interface DevicePermissionsModalProps {
  isOpen: boolean;
  onPermissionsResult: (status: DevicePermissionsStatus) => void;
  onDismiss: () => void;
}

export const DevicePermissionsModal: React.FC<DevicePermissionsModalProps> = ({
  isOpen,
  onPermissionsResult,
  onDismiss,
}) => {
  const [isChecking, setIsChecking] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  if (!isOpen) return null;

  const handleRequestDevices = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setIsBlocked(true);
      onPermissionsResult({ micDenied: true, cameraDenied: true });
      return;
    }

    setIsChecking(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      stream.getTracks().forEach((t) => t.stop());
      setIsBlocked(false);
      onPermissionsResult({ micDenied: false, cameraDenied: false });
      onDismiss();
    } catch {
      setIsBlocked(true);
      onPermissionsResult({ micDenied: true, cameraDenied: true });
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="device-permissions-banner"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-zinc-950/95 border border-zinc-800 p-4 shadow-2xl backdrop-blur-md text-zinc-100"
    >
      <div className="flex items-start gap-3">
        <div
          className={`p-2 rounded-xl border shrink-0 ${
            isBlocked
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
              : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-400'
          }`}
        >
          {isBlocked ? <AlertTriangle className="w-5 h-5" /> : <Video className="w-5 h-5" />}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                {isBlocked ? 'Camera & Microphone Blocked' : 'Allow Camera & Microphone'}
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isBlocked
                  ? 'Your teacher will not be able to hear or see you until permissions are enabled.'
                  : 'Enable your camera and mic so your teacher can see and hear you in class.'}
              </p>
            </div>
            <button
              type="button"
              data-testid="dismiss-permissions-btn"
              onClick={onDismiss}
              aria-label="Dismiss device permissions banner"
              className="p-1 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isBlocked && (
            <div
              data-testid="permissions-blocked-guidance"
              className="rounded-xl bg-rose-950/40 border border-rose-500/30 p-2.5 text-xs text-rose-200 leading-relaxed"
            >
              Microphone/Camera blocked in browser settings. Click the lock or camera icon in your browser&apos;s address bar to allow access, then click Retry.
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              data-testid="allow-devices-btn"
              disabled={isChecking}
              onClick={handleRequestDevices}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              {isBlocked ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isChecking ? 'Checking...' : 'Retry Permissions'}</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" />
                  <span>{isChecking ? 'Requesting...' : 'Allow Camera & Mic'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
