'use client';

import React, { useState, useEffect, useId, useRef, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import {
  X,
  MessageSquarePlus,
  Bug,
  Lightbulb,
  Calculator,
  Smile,
  Send,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Info,
  ChevronDown,
  ChevronUp,
  Keyboard,
  Mic,
  Square,
  RotateCcw,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import {
  FeedbackCategory,
  FeedbackDiagnostics,
  FeedbackSubmissionResult,
  collectClientDiagnostics,
  submitFeedback,
  buildFeedbackWhatsAppUrl,
} from '@/lib/feedback/submitFeedback';
import {
  type FeedbackVoiceAttachment,
  MAX_VOICE_FEEDBACK_SECONDS,
  MAX_VOICE_FEEDBACK_BYTES,
  VOICE_AUTOCUTOFF_BYTES,
  selectPreferredAudioMimeType,
  normalizeAudioMimeType,
  resolveVoiceFilename,
  formatRecordingDuration,
  validateVoiceAttachment,
} from '@/lib/feedback/voiceFeedback';
import {
  sanitizeFeedbackRoute,
  formatConciseBrowserLabel,
} from '@/lib/feedback/sanitizeFeedbackRoute';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory?: FeedbackCategory;
  initialModuleRoute?: string;
  initialInputMode?: 'text' | 'voice';
  initialVoiceUnsupported?: boolean;
  initialVoiceAttachment?: FeedbackVoiceAttachment | null;
}

const CATEGORIES: {
  id: FeedbackCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  placeholder: string;
}[] = [
  {
    id: 'bug',
    label: 'Bug / Issue',
    icon: Bug,
    description: 'Something is broken or behaving unexpectedly',
    placeholder: 'What happened, what did you expect, or which calculation looks incorrect?',
  },
  {
    id: 'feature',
    label: 'Feature Request',
    icon: Lightbulb,
    description: 'New workflow, export, or compliance idea',
    placeholder: 'What feature or South African workflow would help your property portfolio?',
  },
  {
    id: 'data_math',
    label: 'SA Tax / Math',
    icon: Calculator,
    description: 'SARS rates, LSSA scale, municipal tariffs',
    placeholder: 'Which municipal tariff, transfer duty scale, or financial formula needs adjustment?',
  },
  {
    id: 'ux',
    label: 'General UX',
    icon: Smile,
    description: 'Speed, layout, mobile design feedback',
    placeholder: 'How can we make this workflow faster, smoother, or clearer?',
  },
];

const ROUTE_OPTIONS = [
  { value: '/', label: 'Overview Dashboard (/)' },
  { value: '/rentals', label: 'Rental Portfolio (/rentals)' },
  { value: '/analyzer', label: 'Opportunity Analyzer (/analyzer)' },
  { value: '/developments', label: 'Developments Manager (/developments)' },
  { value: '/flips', label: 'Buy-and-Flip BoQ (/flips)' },
  { value: '/funding', label: 'Funding & Campaigns (/funding)' },
  { value: '/proposal', label: 'Investment Proposals & Feasibility (/proposal)' },
  { value: '/tasks', label: 'Tasks & Milestones (/tasks)' },
  { value: '/settings', label: 'Investor Profile & Settings (/settings)' },
  { value: '/statement', label: 'Tenant Statement Portal (/statement)' },
  { value: '/other', label: 'Other / General Platform' },
];

export default function FeedbackModal({
  isOpen,
  onClose,
  initialCategory = 'bug',
  initialModuleRoute,
  initialInputMode = 'text',
  initialVoiceUnsupported = false,
  initialVoiceAttachment = null,
}: FeedbackModalProps) {
  const currentPath = usePathname();
  const titleId = useId();
  const descId = useId();

  const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
  const [moduleRoute, setModuleRoute] = useState<string>(() =>
    sanitizeFeedbackRoute(initialModuleRoute || currentPath || '/')
  );
  const [inputMode, setInputMode] = useState<'text' | 'voice'>(initialInputMode);
  const [message, setMessage] = useState('');
  const [contactOptional, setContactOptional] = useState('');
  const [diagnostics, setDiagnostics] = useState<FeedbackDiagnostics | null>(null);
  const [showDiagnosticsDetails, setShowDiagnosticsDetails] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedWithVoice, setSubmittedWithVoice] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<FeedbackSubmissionResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Voice recording state & resource refs
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [voiceAttachment, setVoiceAttachment] = useState<FeedbackVoiceAttachment | null>(
    initialVoiceAttachment
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [voiceUnsupported, setVoiceUnsupported] = useState<boolean>(initialVoiceUnsupported);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const accumulatedBytesRef = useRef<number>(0);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedSecRef = useRef<number>(0);
  const previewUrlRef = useRef<string | null>(null);
  const discardOnStopRef = useRef<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const isOpenRef = useRef<boolean>(isOpen);
  const recordingSessionIdRef = useRef<number>(0);

  isOpenRef.current = isOpen;

  const clearRecordingTimer = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const stopMediaStreamTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore already-stopped track errors
        }
      });
      mediaStreamRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(previewUrlRef.current);
      } catch {
        // Ignore revoke errors
      }
    }
    previewUrlRef.current = null;
    setPreviewUrl(null);
  }, []);

  const cleanupVoiceResources = useCallback(
    (clearClip = false) => {
      clearRecordingTimer();
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        discardOnStopRef.current = true;
        try {
          recorder.ondataavailable = null;
          recorder.onstop = null;
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        } catch {
          // Ignore recorder shutdown errors
        }
        mediaRecorderRef.current = null;
      }
      stopMediaStreamTracks();
      chunksRef.current = [];
      accumulatedBytesRef.current = 0;
      recordingSessionIdRef.current += 1;
      elapsedSecRef.current = 0;
      setIsRecording(false);
      setElapsedSec(0);
      if (clearClip) {
        revokePreviewUrl();
        setVoiceAttachment(null);
        setVoiceError(null);
      }
    },
    [clearRecordingTimer, stopMediaStreamTracks, revokePreviewUrl]
  );

  const handleClose = useCallback(() => {
    if (isSubmittingRef.current) return;
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    isOpenRef.current = false;
    cleanupVoiceResources(true);
    onClose();
  }, [cleanupVoiceResources, onClose]);

  const backdropDismissProps = useModalBackdropDismiss(handleClose, isSubmitting);

  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({
    onClose: handleClose,
    disabled: isSubmitting,
  });

  // Initialize diagnostics, route, category, browser voice support, and reset state on open
  useEffect(() => {
    if (isOpen) {
      isOpenRef.current = true;
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
      setCategory(initialCategory);
      setInputMode(initialInputMode);
      setDiagnostics(collectClientDiagnostics());
      setModuleRoute(sanitizeFeedbackRoute(initialModuleRoute || currentPath || '/'));
      setIsSubmitted(false);
      setSubmittedWithVoice(false);
      setSubmissionResult(null);
      setErrorMessage(null);
      setVoiceAttachment(initialVoiceAttachment);
      setVoiceError(null);
      setElapsedSec(0);
      elapsedSecRef.current = 0;
      setIsRecording(false);

      if (initialVoiceUnsupported) {
        setVoiceUnsupported(true);
      } else {
        const supported =
          typeof window !== 'undefined' &&
          typeof MediaRecorder !== 'undefined' &&
          Boolean(navigator?.mediaDevices?.getUserMedia);
        setVoiceUnsupported(!supported);
      }
    } else {
      isOpenRef.current = false;
      cleanupVoiceResources(true);
    }
    return () => {
      isOpenRef.current = false;
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
      cleanupVoiceResources(true);
    };
  }, [
    isOpen,
    initialCategory,
    initialModuleRoute,
    initialInputMode,
    initialVoiceUnsupported,
    initialVoiceAttachment,
    currentPath,
    cleanupVoiceResources,
  ]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const activeCategoryConfig =
    CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

  const stopRecording = () => {
    clearRecordingTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        stopMediaStreamTracks();
        setIsRecording(false);
      }
    } else {
      stopMediaStreamTracks();
      setIsRecording(false);
    }
  };

  const startRecording = async () => {
    setErrorMessage(null);
    setVoiceError(null);

    if (
      typeof window === 'undefined' ||
      typeof MediaRecorder === 'undefined' ||
      !navigator?.mediaDevices?.getUserMedia
    ) {
      setVoiceUnsupported(true);
      setVoiceError('Voice recording is not supported in this browser. Switch to typing to send your feedback.');
      return;
    }

    cleanupVoiceResources(true);
    discardOnStopRef.current = false;
    const sessionId = ++recordingSessionIdRef.current;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err: unknown) {
      if (!isOpenRef.current || recordingSessionIdRef.current !== sessionId) {
        return;
      }
      const errName = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setVoiceError('Microphone access was denied. Allow microphone access in your browser settings or switch to typing.');
      } else {
        setVoiceError('Could not access your microphone. Please check your device or switch to typing.');
      }
      return;
    }

    // Stop tracks immediately if modal closed/unmounted or recording restarted while awaiting permission
    if (
      !isOpenRef.current ||
      discardOnStopRef.current ||
      recordingSessionIdRef.current !== sessionId
    ) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore already-stopped track errors
        }
      });
      return;
    }

    mediaStreamRef.current = stream;
    chunksRef.current = [];
    accumulatedBytesRef.current = 0;

    const preferredMime = selectPreferredAudioMimeType((mime) =>
      typeof MediaRecorder.isTypeSupported === 'function'
        ? MediaRecorder.isTypeSupported(mime)
        : false
    );

    let recorder: MediaRecorder;
    try {
      const options: MediaRecorderOptions = preferredMime
        ? { mimeType: preferredMime, audioBitsPerSecond: 32000 }
        : { audioBitsPerSecond: 32000 };
      recorder = new MediaRecorder(stream, options);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        stopMediaStreamTracks();
        setVoiceUnsupported(true);
        setVoiceError('Could not initialize audio recording in this browser. Please switch to typing.');
        return;
      }
    }

    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
        accumulatedBytesRef.current += event.data.size;
        if (accumulatedBytesRef.current >= VOICE_AUTOCUTOFF_BYTES) {
          stopRecording();
        }
      }
    };

    recorder.onstop = () => {
      clearRecordingTimer();
      stopMediaStreamTracks();
      mediaRecorderRef.current = null;
      setIsRecording(false);

      if (discardOnStopRef.current) {
        chunksRef.current = [];
        discardOnStopRef.current = false;
        return;
      }

      const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
      const normalizedMime = normalizeAudioMimeType(rawMime) || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type: normalizedMime });
      chunksRef.current = [];
      const finalDuration = Math.min(
        MAX_VOICE_FEEDBACK_SECONDS,
        Math.max(1, elapsedSecRef.current)
      );

      if (blob.size <= 0) {
        setVoiceError('No audio was captured. Please try recording again or switch to typing.');
        return;
      }

      if (blob.size > MAX_VOICE_FEEDBACK_BYTES) {
        setVoiceError('Recording exceeds the 750 KB limit. Please record a shorter voice note.');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        if (
          !isOpenRef.current ||
          discardOnStopRef.current ||
          recordingSessionIdRef.current !== sessionId
        ) {
          return;
        }
        const resultStr = typeof reader.result === 'string' ? reader.result : '';
        const base64 = resultStr.replace(/^data:[^;,]+(?:;[^,]+)*;base64,/i, '');
        const candidate: FeedbackVoiceAttachment = {
          base64,
          mimeType: normalizedMime,
          filename: resolveVoiceFilename(normalizedMime),
          durationSec: finalDuration,
          sizeBytes: blob.size,
        };
        const validation = validateVoiceAttachment(candidate);
        if (!validation.valid) {
          setVoiceError(validation.error);
          return;
        }
        revokePreviewUrl();
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreviewUrl(url);
        setVoiceAttachment(validation.normalized);
        setVoiceError(null);
      };
      reader.onerror = () => {
        if (
          !isOpenRef.current ||
          discardOnStopRef.current ||
          recordingSessionIdRef.current !== sessionId
        ) {
          return;
        }
        setVoiceError('Failed to process the recorded audio. Please try again.');
      };
      reader.readAsDataURL(blob);
    };

    elapsedSecRef.current = 0;
    setElapsedSec(0);
    setIsRecording(true);
    recorder.start(1000);

    timerIntervalRef.current = setInterval(() => {
      const next = elapsedSecRef.current + 1;
      elapsedSecRef.current = next;
      setElapsedSec(next);
      if (next >= MAX_VOICE_FEEDBACK_SECONDS) {
        stopRecording();
      }
    }, 1000);
  };

  const handleDeleteVoiceNote = () => {
    cleanupVoiceResources(true);
  };

  const handleReRecord = () => {
    cleanupVoiceResources(true);
    void startRecording();
  };

  const canSubmit =
    !isSubmitting && !isRecording && (Boolean(message.trim()) || Boolean(voiceAttachment));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    if (isRecording) {
      setErrorMessage('Stop recording before submitting your feedback.');
      return;
    }
    if (!message.trim() && !voiceAttachment) {
      setErrorMessage('Please enter a feedback message or record a voice note before submitting.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    const diag = diagnostics || collectClientDiagnostics();
    const hadVoice = Boolean(voiceAttachment);

    try {
      const result = await submitFeedback({
        category,
        moduleRoute: sanitizeFeedbackRoute(moduleRoute),
        message: message.trim(),
        contactOptional: contactOptional.trim() || null,
        diagnostics: diag,
        voiceAttachment: voiceAttachment || undefined,
      });

      if (!result.success) {
        setErrorMessage(
          result.error ||
            'Failed to record feedback. Please try again or use the WhatsApp button below.'
        );
        return;
      }

      setSubmissionResult(result);
      setSubmittedWithVoice(hadVoice);
      setIsSubmitted(true);
      setMessage('');
      setInputMode('text');
      cleanupVoiceResources(true);

      // Auto close after 2.5s on success
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
      }
      autoCloseTimerRef.current = setTimeout(() => {
        handleClose();
      }, 2500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to submit feedback.';
      setErrorMessage(msg);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSendWhatsApp = () => {
    if (!message.trim()) {
      setErrorMessage('Please enter a message to send via WhatsApp.');
      return;
    }
    const diag = diagnostics || collectClientDiagnostics();
    const url = buildFeedbackWhatsAppUrl({
      category,
      moduleRoute: sanitizeFeedbackRoute(moduleRoute),
      message: message.trim(),
      contactOptional: contactOptional.trim() || null,
      diagnostics: diag,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      {...backdropDismissProps}
    >

      <div
        data-testid="feedback-modal-container"
        style={sheetStyle}
        className="bg-slate-900 border-t sm:border border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg max-h-[88svh] sm:max-h-[85vh] flex flex-col overflow-hidden text-slate-100 animate-in slide-in-from-bottom sm:zoom-in-95 duration-200"
      >
        <BottomSheetHandle tone="dark" {...dragHandleProps} />
        {/* Header */}
        <div
          {...dragHandleProps}
          className="p-4 md:p-5 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900/90 backdrop-blur-xs touch-none sm:touch-auto select-none sm:select-auto"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <MessageSquarePlus className="w-5 h-5" />
            </div>
            <div>
              <h2
                id={titleId}
                className="text-base font-bold text-white tracking-tight flex items-center gap-2"
              >
                <span>Feedback &amp; Ideas</span>
                <span className="text-[10px] font-semibold bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded-full uppercase">
                  Beta
                </span>
              </h2>
              <p id={descId} className="text-xs text-slate-400 mt-0.5">
                Help improve South African property investing workflows.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close feedback modal"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 md:p-6 overflow-y-auto space-y-4">
          {isSubmitted ? (
            <div
              data-testid="feedback-success-state"
              className="py-8 text-center space-y-3 animate-in fade-in zoom-in-95"
            >
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white">Thank You for Your Feedback!</h3>
              <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                Your report has been logged to the feedback registry and alerted to the engineering team.
                {submissionResult?.emailDispatched && (
                  <span className="block mt-1 text-emerald-400 font-medium">
                    {submittedWithVoice
                      ? '• Voice note attached and dispatched via Resend.'
                      : '• Transactional notification dispatched via Resend.'}
                  </span>
                )}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Category Pills */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
                  Category
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const isSelected = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-950/60 border-emerald-500/80 text-white shadow-xs'
                            : 'bg-slate-800/40 border-slate-700/60 text-slate-300 hover:border-slate-600 hover:bg-slate-800/80'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-emerald-500 text-white'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold truncate leading-tight">
                            {cat.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Module Route Dropdown */}
              <div>
                <label
                  htmlFor="feedback-module-route"
                  className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider"
                >
                  Module / Page
                </label>
                <select
                  id="feedback-module-route"
                  value={moduleRoute}
                  onChange={(e) => setModuleRoute(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                >
                  {ROUTE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  {!ROUTE_OPTIONS.some((o) => o.value === moduleRoute) && (
                    <option value={moduleRoute}>Custom: {moduleRoute}</option>
                  )}
                </select>
              </div>

              {/* Message / Voice Note Section */}
              <div>
                <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                  <label
                    htmlFor="feedback-message-input"
                    className="block text-xs font-semibold text-slate-300 uppercase tracking-wider"
                  >
                    Feedback Message <span className="text-emerald-400">*</span>
                  </label>

                  <div
                    role="tablist"
                    aria-label="Feedback input mode"
                    className="bg-slate-950 border border-slate-700 p-0.5 rounded-lg inline-flex items-center shrink-0"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={inputMode === 'text'}
                      data-testid="feedback-mode-text"
                      onClick={() => {
                        setInputMode('text');
                        setErrorMessage(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        inputMode === 'text'
                          ? 'bg-slate-800 text-white shadow-2xs'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Keyboard className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Type</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={inputMode === 'voice'}
                      data-testid="feedback-mode-voice"
                      onClick={() => {
                        setInputMode('voice');
                        setErrorMessage(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        inputMode === 'voice'
                          ? 'bg-slate-800 text-white shadow-2xs'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Voice Note</span>
                    </button>
                  </div>
                </div>

                {inputMode === 'text' ? (
                  <div className="space-y-1.5">
                    <textarea
                      id="feedback-message-input"
                      data-testid="feedback-message-textarea"
                      rows={4}
                      required={!voiceAttachment}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={activeCategoryConfig.placeholder}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors resize-y min-h-[90px]"
                    />
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      {voiceAttachment ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-700/70 text-emerald-300 font-medium tabular-nums">
                          <Mic className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                          <span>{`Voice note attached (${formatRecordingDuration(voiceAttachment.durationSec)})`}</span>
                        </span>
                      ) : (
                        <span />
                      )}
                      <span className="text-slate-400 tabular-nums">{message.length} chars</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(voiceUnsupported || voiceError) && (
                      <div
                        data-testid="feedback-voice-unsupported"
                        className="rounded-xl bg-amber-950/40 border border-amber-700/60 p-3.5 text-amber-200 space-y-2.5"
                      >
                        <div className="flex items-start gap-2 text-xs leading-relaxed">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" strokeWidth={1.75} />
                          <span>
                            {voiceError ||
                              'Voice note recording is not supported in this browser. Switch to typing to send your feedback.'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="feedback-switch-to-typing-btn"
                            onClick={() => {
                              setInputMode('text');
                              setVoiceError(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-600/60 text-amber-100 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Keyboard className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>Switch to Typing</span>
                          </button>
                          {!voiceUnsupported && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoiceError(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                              <span>Try Again</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {isRecording ? (
                      <div
                        data-testid="feedback-voice-recording"
                        className="rounded-xl bg-slate-950 border border-rose-800/80 p-4 flex flex-col sm:flex-row items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-950/70 border border-rose-700/80 text-rose-300 text-[11px] font-bold">
                            <Mic className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>Recording</span>
                          </span>
                          <span
                            data-testid="feedback-voice-timer"
                            className="text-sm font-mono font-bold text-white tabular-nums"
                          >
                            {`${formatRecordingDuration(elapsedSec)} / ${formatRecordingDuration(MAX_VOICE_FEEDBACK_SECONDS)}`}
                          </span>
                        </div>
                        <button
                          type="button"
                          data-testid="feedback-stop-btn"
                          onClick={stopRecording}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          <span>Stop Recording</span>
                        </button>
                      </div>
                    ) : voiceAttachment ? (
                      <div
                        data-testid="feedback-voice-preview"
                        className="rounded-xl bg-slate-950 border border-slate-700 p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-700/70 text-emerald-300 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              <span>Voice Note Ready</span>
                            </span>
                            <span className="text-[11px] font-mono font-semibold text-slate-300 tabular-nums">
                              {formatRecordingDuration(voiceAttachment.durationSec)}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono truncate">
                              {voiceAttachment.filename}
                            </span>
                          </div>
                        </div>

                        <audio
                          controls
                          preload="metadata"
                          src={previewUrl || undefined}
                          className="w-full h-9"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
                          <span className="text-[10px] text-slate-400">
                            Attached directly to your feedback email (not stored locally).
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              data-testid="feedback-rerecord-btn"
                              onClick={handleReRecord}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              <span>Re-record</span>
                            </button>
                            <button
                              type="button"
                              data-testid="feedback-delete-voice-btn"
                              onClick={handleDeleteVoiceNote}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-700/80 text-slate-300 hover:text-rose-300 text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : !voiceUnsupported && !voiceError ? (
                      <div className="rounded-xl bg-slate-950 border border-slate-700 p-4 text-center space-y-2.5">
                        <button
                          type="button"
                          data-testid="feedback-record-btn"
                          onClick={() => void startRecording()}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                        >
                          <Mic className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                          <span>Record Voice Note</span>
                        </button>
                        <p className="text-[11px] text-slate-400">
                          Up to 60 seconds • Attached to your feedback email
                        </p>
                      </div>
                    ) : null}
                    <p
                      data-testid="feedback-voice-privacy-notice"
                      className="text-[11px] leading-relaxed text-slate-400 px-0.5"
                    >
                      Audio is emailed only to our team to review your feedback — please avoid sharing sensitive tenant or client details.
                    </p>
                  </div>
                )}
              </div>

              {/* Optional Contact Input */}
              <div>
                <label
                  htmlFor="feedback-contact-input"
                  className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider"
                >
                  Contact Info <span className="text-slate-400 font-normal lowercase">(optional — for follow-up)</span>
                </label>
                <input
                  id="feedback-contact-input"
                  type="text"
                  value={contactOptional}
                  onChange={(e) => setContactOptional(e.target.value)}
                  placeholder="Email or WhatsApp number (e.g. 082 123 4567)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                />
              </div>

              {/* Compact Collapsible Diagnostics Pill */}
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={() => setShowDiagnosticsDetails(!showDiagnosticsDetails)}
                  className="w-full flex items-center justify-between text-left text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Info className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Auto Diagnostics Attached</span>
                    <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.2 rounded font-mono">
                      POPIA Safe
                    </span>
                  </span>
                  {showDiagnosticsDetails ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {showDiagnosticsDetails && diagnostics && (
                  <div className="mt-2 pt-2 border-t border-slate-800 space-y-1 font-mono text-[10px] text-slate-400 animate-in fade-in">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Viewport:</span>
                      <span className="text-slate-300">{diagnostics.viewport}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Storage:</span>
                      <span className="text-slate-300">{diagnostics.storageMode}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Demo State:</span>
                      <span className="text-slate-300">{diagnostics.demoStatus}</span>
                    </div>
                    {diagnostics.userAgent && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 shrink-0">Browser:</span>
                        <span
                          className="text-slate-300 truncate text-right"
                          title={diagnostics.userAgent}
                        >
                          {formatConciseBrowserLabel(diagnostics.userAgent)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {errorMessage && (
                <div
                  data-testid="feedback-error-banner"
                  className="p-3 rounded-lg bg-rose-950/40 border border-rose-800 text-rose-300 text-xs space-y-2"
                >
                  <p>{errorMessage}</p>
                  {voiceAttachment && !isSubmitting && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="submit"
                        data-testid="feedback-error-retry-voice-btn"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-900/60 hover:bg-rose-800/70 border border-rose-700/80 text-rose-100 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span>Retry Voice Note</span>
                      </button>
                      <button
                        type="button"
                        data-testid="feedback-error-switch-to-typing-btn"
                        onClick={() => {
                          setInputMode('text');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <Keyboard className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span>Switch to Typing</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-2 flex flex-col sm:flex-row items-center gap-2">
                <button
                  type="submit"
                  disabled={!canSubmit}
                  data-testid="feedback-submit-button"
                  className="w-full sm:flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg shadow-sm transition-colors cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Submit Feedback</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSendWhatsApp}
                  disabled={!message.trim()}
                  data-testid="feedback-whatsapp-button"
                  className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-400 hover:text-emerald-300 text-xs font-semibold rounded-lg border border-slate-700 transition-colors cursor-pointer"
                  title={
                    inputMode === 'voice' && !message.trim()
                      ? 'WhatsApp supports typed feedback only — use Submit Feedback to email your voice note'
                      : 'Open formatted feedback directly in WhatsApp'
                  }
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Send via WhatsApp</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
