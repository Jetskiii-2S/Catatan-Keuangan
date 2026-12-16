import { ArrowLeft, ArrowRight, BookOpen, Check, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { GuideStepConfig } from '../config/userGuide';
import type { NavTab } from '../types/finance';

export interface GuideBaseline {
  incomeCount: number;
  expenseCount: number;
  targetCount: number;
}

export interface PersistedGuideState {
  active: boolean;
  stepIndex: number;
  baseline: GuideBaseline;
}

interface InteractiveGuideOverlayProps {
  steps: GuideStepConfig[];
  state: PersistedGuideState;
  activeTab: NavTab;
  incomeCount: number;
  expenseCount: number;
  targetCount: number;
  onStepChange: (nextIndex: number, newBaseline?: GuideBaseline) => void;
  onTabChange: (tab: NavTab) => void;
  onClose: () => void;
}

const HIGHLIGHT_CLASSES = [
  'ring-2',
  'ring-teal-500',
  'ring-offset-2',
  'dark:ring-offset-slate-950',
  'transition-shadow',
];

export function InteractiveGuideOverlay({
  steps,
  state,
  activeTab,
  incomeCount,
  expenseCount,
  targetCount,
  onStepChange,
  onTabChange,
  onClose,
}: InteractiveGuideOverlayProps) {
  const currentStep = steps[state.stepIndex];
  const lastHighlightedRef = useRef<HTMLElement | null>(null);

  const currentCounts = useMemo<GuideBaseline>(
    () => ({ incomeCount, expenseCount, targetCount }),
    [incomeCount, expenseCount, targetCount]
  );

  // Pastikan tab aktif sesuai langkah panduan (kecuali saat menunggu user klik Summary)
  useEffect(() => {
    if (!state.active || !currentStep) return;
    if (
      currentStep.actionType !== 'visit_summary' &&
      activeTab !== currentStep.tab
    ) {
      onTabChange(currentStep.tab);
    }
  }, [state.active, state.stepIndex, currentStep, activeTab, onTabChange]);

  // Sorot elemen target asli tanpa menutupi field atau keyboard
  useEffect(() => {
    const prev = lastHighlightedRef.current;
    if (prev) {
      prev.classList.remove(...HIGHLIGHT_CLASSES);
      lastHighlightedRef.current = null;
    }

    if (!state.active || !currentStep) return;

    const timer = setTimeout(() => {
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>(currentStep.targetSelector)
      );
      const visible =
        candidates.find((el) => el.offsetParent !== null) ?? candidates[0];
      if (visible) {
        visible.classList.add(...HIGHLIGHT_CLASSES);
        lastHighlightedRef.current = visible;
        visible.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 80);

    return () => {
      clearTimeout(timer);
      if (lastHighlightedRef.current) {
        lastHighlightedRef.current.classList.remove(...HIGHLIGHT_CLASSES);
        lastHighlightedRef.current = null;
      }
    };
  }, [state.active, state.stepIndex, currentStep, activeTab]);

  // Lanjut otomatis ketika aksi nyata pengguna berhasil
  useEffect(() => {
    if (!state.active || !currentStep) return;

    let completed = false;
    if (
      currentStep.actionType === 'add_income' &&
      incomeCount > state.baseline.incomeCount
    ) {
      completed = true;
    } else if (
      currentStep.actionType === 'add_expense' &&
      expenseCount > state.baseline.expenseCount
    ) {
      completed = true;
    } else if (
      currentStep.actionType === 'visit_summary' &&
      activeTab === 'summary'
    ) {
      completed = true;
    } else if (
      currentStep.actionType === 'create_target' &&
      targetCount > state.baseline.targetCount
    ) {
      completed = true;
    }

    if (completed) {
      const nextIdx = state.stepIndex + 1;
      if (nextIdx >= steps.length) {
        onClose();
      } else {
        onStepChange(nextIdx, currentCounts);
      }
    }
  }, [
    state.active,
    state.stepIndex,
    state.baseline,
    currentStep,
    incomeCount,
    expenseCount,
    targetCount,
    activeTab,
    steps.length,
    currentCounts,
    onStepChange,
    onClose,
  ]);

  if (!state.active || !currentStep) return null;

  const isFirst = state.stepIndex === 0;
  const isLast = state.stepIndex === steps.length - 1;

  return (
    <div className="fixed top-14 md:top-4 right-3 left-3 md:left-auto md:w-96 z-40 pointer-events-none">
      <div className="pointer-events-auto rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur border-2 border-teal-500 shadow-lg p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300 flex items-center gap-1">
            <BookOpen className="w-3 h-3" />
            Langkah {state.stepIndex + 1} dari {steps.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1"
          >
            Lewati
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div>
          <h4 className="font-bold text-sm text-slate-900 dark:text-white">
            {currentStep.title}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
            {currentStep.description}
          </p>
          {currentStep.actionHint && (
            <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 mt-1 flex items-center gap-1">
              <Sparkles className="w-3 h-3 shrink-0" />
              {currentStep.actionHint}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() =>
              !isFirst && onStepChange(state.stepIndex - 1, currentCounts)
            }
            disabled={isFirst}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-30 flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali
          </button>

          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onClose();
              } else {
                onStepChange(state.stepIndex + 1, currentCounts);
              }
            }}
            className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1"
          >
            {isLast ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Selesai
              </>
            ) : (
              <>
                Lanjut
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
