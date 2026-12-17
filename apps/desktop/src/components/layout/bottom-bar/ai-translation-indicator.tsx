import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@deadlock-mods/ui/components/tooltip";
import { SparkleIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  useAiTranslationRuntime,
  useAiTranslationSettings,
} from "@/lib/ai-translation";
import type { AiTranslationRuntimeStatus } from "@/lib/ai-translation/types";
import { cn } from "@/lib/utils";

const STATUS_KEYS = {
  disabled: "aiTranslation.status.disabled",
  checking: "aiTranslation.status.checking",
  ready: "aiTranslation.status.ready",
  translating: "aiTranslation.status.translating",
  unavailable: "aiTranslation.status.unavailable",
  error: "aiTranslation.status.error",
} satisfies Record<AiTranslationRuntimeStatus, string>;

const STATUS_CLASSES = {
  disabled: "text-muted-foreground",
  checking: "text-sky-400 animate-pulse",
  ready: "text-sky-400",
  translating: "text-sky-400 animate-pulse",
  unavailable: "text-amber-400",
  error: "text-red-500",
} satisfies Record<AiTranslationRuntimeStatus, string>;

export const AiTranslationIndicator = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const settings = useAiTranslationSettings();
  const runtime = useAiTranslationRuntime();
  const isChinese =
    i18n.language === "zh-CN" || i18n.language.startsWith("zh-CN-");
  if (!settings.enabled || !isChinese) return null;

  const label = t(STATUS_KEYS[runtime.status], {
    count: runtime.pending,
  });
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label={label}
          className='flex cursor-pointer items-center justify-center gap-0.5 rounded p-0.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'
          data-dmm-no-translate
          onClick={() =>
            navigate("/settings", { state: { activeTab: "application" } })
          }
          type='button'>
          <SparkleIcon
            className={cn("h-3.5 w-3.5", STATUS_CLASSES[runtime.status])}
          />
          {runtime.status === "translating" && runtime.pending > 0 && (
            <span className='font-medium text-[10px] text-sky-400'>
              {runtime.pending}
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side='top' sideOffset={8}>
        <p>{label}</p>
      </TooltipContent>
    </Tooltip>
  );
};
