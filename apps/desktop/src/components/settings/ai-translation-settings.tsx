import {
  ArrowClockwiseIcon,
  EyeIcon,
  EyeSlashIcon,
  SparkleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { Button } from "@deadlock-mods/ui/components/button";
import { Input } from "@deadlock-mods/ui/components/input";
import { Label } from "@deadlock-mods/ui/components/label";
import { Switch } from "@deadlock-mods/ui/components/switch";
import { toast } from "@deadlock-mods/ui/components/sonner";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingRow, SwitchStatus } from "@/components/settings/setting-row";
import {
  aiTranslationController,
  setAiTranslationConcurrency,
  setAiTranslationEnabled,
  setAiTranslationShowOriginal,
  useAiTranslationRuntime,
  useAiTranslationSettings,
} from "@/lib/ai-translation";
import {
  AI_PROVIDER_PRESETS,
  type AiProviderPreset,
} from "@/lib/ai-translation/providers";
import {
  MAX_AI_TRANSLATION_CONCURRENCY,
  MIN_AI_TRANSLATION_CONCURRENCY,
  type AiProviderAuthMode,
  type AiProviderProtocol,
  type AiProviderView,
  type AiTranslationRuntimeStatus,
} from "@/lib/ai-translation/types";
import { cn } from "@/lib/utils";

const STATUS_KEYS = {
  disabled: "aiTranslation.status.disabled",
  checking: "aiTranslation.status.checking",
  ready: "aiTranslation.status.ready",
  translating: "aiTranslation.status.translating",
  unavailable: "aiTranslation.status.unavailable",
  error: "aiTranslation.status.error",
} satisfies Record<AiTranslationRuntimeStatus, string>;

const STATUS_DOT_CLASSES = {
  disabled: "bg-muted-foreground/50",
  checking: "bg-sky-400 animate-pulse",
  ready: "bg-emerald-400",
  translating: "bg-sky-400 animate-pulse",
  unavailable: "bg-amber-400",
  error: "bg-red-500",
} satisfies Record<AiTranslationRuntimeStatus, string>;

const SWITCH_ID = "settings-ai-translation";
const MODEL_SELECT_ID = "ai-provider-model-select";

type EditorMode = "preset" | "custom";

function uniqueModels(models: string[]) {
  return [...new Set(models.map((model) => model.trim()).filter(Boolean))];
}

function presetIsCustom(preset: AiProviderPreset) {
  return preset.id.startsWith("custom-");
}

function providerMatchesPreset(
  provider: AiProviderView,
  preset: AiProviderPreset,
) {
  if (provider.name === preset.name) return true;
  if (!preset.baseUrl) return provider.id === preset.id;
  const providerBase = provider.baseUrl.replace(/\/+$/u, "");
  const presetBase = preset.baseUrl.replace(/\/+$/u, "");
  return (
    providerBase === presetBase || providerBase.startsWith(`${presetBase}/`)
  );
}

export const AiTranslationSettings = () => {
  const { t, i18n } = useTranslation();
  const settings = useAiTranslationSettings();
  const runtime = useAiTranslationRuntime();
  const uiIsChinese =
    i18n.language === "zh-CN" || i18n.language.startsWith("zh-CN-");
  const activeProvider = runtime.providers.find(
    (provider) => provider.id === runtime.activeProviderId,
  );
  const configuredProviders = runtime.providers.filter(
    (provider) =>
      provider.selectedModel &&
      (provider.authMode === "none" || provider.hasApiKey),
  );
  const hasUsableProvider = runtime.configured === true;
  const viewingOriginal =
    settings.enabled &&
    settings.showOriginal &&
    uiIsChinese &&
    hasUsableProvider;
  const statusText = viewingOriginal
    ? t("aiTranslation.viewingOriginal")
    : t(STATUS_KEYS[runtime.status], { count: runtime.pending });

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<EditorMode>("preset");
  const [presetId, setPresetId] = useState("deepseek");
  const [providerName, setProviderName] = useState("DeepSeek");
  const [protocol, setProtocol] = useState<AiProviderProtocol>("openai");
  const [baseUrl, setBaseUrl] = useState("https://api.deepseek.com");
  const [authMode, setAuthMode] = useState<AiProviderAuthMode>("bearer");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [manualModel, setManualModel] = useState("");
  const [fetchingModels, setFetchingModels] = useState(false);
  const [savingProvider, setSavingProvider] = useState(false);

  const editingProvider = editingId
    ? runtime.providers.find((provider) => provider.id === editingId)
    : undefined;
  const modelOptions = useMemo(
    () => uniqueModels([...availableModels, selectedModel]),
    [availableModels, selectedModel],
  );
  const providerKeyReady =
    editingProvider?.hasApiKey === true || authMode === "none";
  const fetchDisabled =
    fetchingModels ||
    !baseUrl.trim() ||
    (authMode !== "none" && !apiKey.trim() && !editingProvider?.hasApiKey);
  const saveDisabled =
    savingProvider ||
    !providerName.trim() ||
    !baseUrl.trim() ||
    !selectedModel.trim();
  const providerAccessNote =
    editorMode === "preset"
      ? AI_PROVIDER_PRESETS.find((preset) => preset.id === presetId)?.accessNote
      : AI_PROVIDER_PRESETS.find(
          (preset) =>
            preset.id ===
            (protocol === "anthropic" ? "custom-anthropic" : "custom-openai"),
        )?.accessNote;

  const resetEditor = () => {
    setEditorOpen(false);
    setEditingId(null);
    setApiKey("");
    setShowKey(false);
    setManualModel("");
  };

  const applyPreset = (preset: AiProviderPreset) => {
    setPresetId(preset.id);
    setProviderName(preset.name);
    setProtocol(preset.protocol);
    setBaseUrl(preset.baseUrl);
    setAuthMode(preset.authMode);
    setAvailableModels(preset.defaultModels);
    setSelectedModel(preset.defaultModels[0] ?? "");
  };

  const openAddProvider = () => {
    const preset =
      AI_PROVIDER_PRESETS.find((item) => item.id === "deepseek") ??
      AI_PROVIDER_PRESETS[0];
    setEditingId(null);
    setEditorMode("preset");
    setApiKey("");
    setManualModel("");
    setShowKey(false);
    if (preset) applyPreset(preset);
    setEditorOpen(true);
  };

  const openEditProvider = (provider: AiProviderView) => {
    const matched = AI_PROVIDER_PRESETS.find(
      (preset) =>
        preset.id === provider.id || providerMatchesPreset(provider, preset),
    );
    setEditingId(provider.id);
    setEditorMode(matched && !presetIsCustom(matched) ? "preset" : "custom");
    setPresetId(
      matched?.id ??
        (provider.protocol === "anthropic"
          ? "custom-anthropic"
          : "custom-openai"),
    );
    setProviderName(provider.name);
    setProtocol(provider.protocol);
    setBaseUrl(provider.baseUrl);
    setAuthMode(provider.authMode);
    setApiKey("");
    setShowKey(false);
    setManualModel("");
    setAvailableModels(
      uniqueModels([...(matched?.defaultModels ?? []), ...provider.models]),
    );
    setSelectedModel(provider.selectedModel ?? provider.models[0] ?? "");
    setEditorOpen(true);
  };

  const switchEditorMode = (mode: EditorMode) => {
    if (mode === editorMode) return;
    setEditorMode(mode);
    if (mode === "custom") {
      const preset =
        AI_PROVIDER_PRESETS.find((item) => item.id === "custom-openai") ??
        AI_PROVIDER_PRESETS[AI_PROVIDER_PRESETS.length - 1];
      setPresetId(preset.id);
      if (!editingProvider) {
        setProviderName(t("aiTranslation.customProviderDefaultName"));
        setProtocol("openai");
        setBaseUrl("");
        setAuthMode("bearer");
        setAvailableModels([]);
        setSelectedModel("");
      }
      return;
    }
    const preset =
      AI_PROVIDER_PRESETS.find(
        (item) => item.id === presetId && !presetIsCustom(item),
      ) ??
      AI_PROVIDER_PRESETS.find((item) => item.id === "opencode-go") ??
      AI_PROVIDER_PRESETS[0];
    if (preset) applyPreset(preset);
  };

  const addManualModel = () => {
    const model = manualModel.trim();
    if (!model) return;
    setAvailableModels((current) => uniqueModels([...current, model]));
    setSelectedModel(model);
    setManualModel("");
  };

  const fetchModels = async () => {
    if (fetchDisabled) return;
    setFetchingModels(true);
    try {
      const response = await aiTranslationController.fetchModels({
        providerId: editingId,
        protocol,
        baseUrl: baseUrl.trim(),
        authMode,
        apiKey: apiKey.trim() || null,
      });
      const models = uniqueModels([
        ...(editingProvider?.models ?? []),
        ...availableModels,
        ...response.models,
      ]);
      setAvailableModels(models);
      setSelectedModel((current) =>
        current && models.includes(current) ? current : (models[0] ?? ""),
      );
      toast.success(
        t("aiTranslation.fetchModelsSuccess", {
          count: response.models.length,
        }),
      );
    } catch (error) {
      toast.error(
        t("aiTranslation.fetchModelsFailed", { error: String(error) }),
      );
    } finally {
      setFetchingModels(false);
    }
  };

  const saveProvider = async () => {
    if (saveDisabled) return;
    setSavingProvider(true);
    try {
      const id =
        editingId ??
        (editorMode === "custom"
          ? `provider-${crypto.randomUUID()}`
          : presetId);
      await aiTranslationController.saveProvider({
        id,
        name: providerName.trim(),
        protocol,
        baseUrl: baseUrl.trim(),
        authMode,
        apiKey: apiKey.trim() || null,
        clearApiKey: false,
        models: uniqueModels([...availableModels, selectedModel]),
        selectedModel: selectedModel.trim(),
      });
      toast.success(t("aiTranslation.providerSaved"));
      resetEditor();
    } catch (error) {
      toast.error(
        t("aiTranslation.providerActionFailed", { error: String(error) }),
      );
    } finally {
      setSavingProvider(false);
    }
  };

  const activateProvider = async (id: string) => {
    try {
      await aiTranslationController.activateProvider(id);
      toast.success(t("aiTranslation.providerActivated"));
    } catch (error) {
      toast.error(
        t("aiTranslation.providerActionFailed", { error: String(error) }),
      );
    }
  };

  const deleteProvider = async (id: string) => {
    try {
      await aiTranslationController.deleteProvider(id);
      if (editingId === id) resetEditor();
      toast.success(t("aiTranslation.providerDeleted"));
    } catch (error) {
      toast.error(
        t("aiTranslation.providerActionFailed", { error: String(error) }),
      );
    }
  };

  return (
    <div className='space-y-4' data-dmm-no-translate>
      <SettingRow
        description={t("aiTranslation.description")}
        descriptionId={`${SWITCH_ID}-description`}
        title={t("aiTranslation.title")}>
        <div className='flex items-center gap-2 text-muted-foreground'>
          <SparkleIcon className='h-4 w-4' />
        </div>
        <Switch
          aria-describedby={`${SWITCH_ID}-description`}
          aria-label={t("aiTranslation.title")}
          checked={settings.enabled}
          disabled={!uiIsChinese}
          id={SWITCH_ID}
          onCheckedChange={setAiTranslationEnabled}
        />
        <SwitchStatus checked={settings.enabled} htmlFor={SWITCH_ID} />
      </SettingRow>

      {!uiIsChinese && (
        <p className='rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-amber-200 text-sm'>
          {t("aiTranslation.requiresChinese")}
        </p>
      )}

      {uiIsChinese && settings.enabled && (
        <div className='space-y-4 rounded-md border border-border/60 bg-background/40 p-4'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex items-center gap-2'>
              <span
                aria-hidden='true'
                className={cn(
                  "h-2 w-2 rounded-full",
                  STATUS_DOT_CLASSES[runtime.status],
                )}
              />
              <span className='font-medium text-sm'>{statusText}</span>
            </div>
            <div className='flex flex-wrap items-center gap-2 text-muted-foreground text-xs'>
              <span>
                {t("aiTranslation.currentProvider", {
                  name: activeProvider?.name ?? t("aiTranslation.none"),
                })}
              </span>
              <span aria-hidden='true'>·</span>
              <span>
                {t("aiTranslation.model", {
                  model: runtime.model || t("aiTranslation.none"),
                })}
              </span>
            </div>
          </div>

          <p className='text-muted-foreground text-xs leading-relaxed'>
            {hasUsableProvider
              ? activeProvider?.authMode === "none"
                ? t("aiTranslation.keylessReady")
                : t("aiTranslation.keyDetected")
              : t("aiTranslation.keyMissing")}
          </p>

          <div className='flex flex-wrap items-center justify-between gap-3 rounded-md border border-border/50 bg-muted/15 px-3 py-2.5'>
            <div className='min-w-0 flex-1'>
              <Label
                className='font-medium text-sm'
                htmlFor='settings-ai-translation-concurrency'>
                {t("aiTranslation.concurrencyTitle")}
              </Label>
              <p className='mt-0.5 text-muted-foreground text-xs leading-relaxed'>
                {t("aiTranslation.concurrencyDescription")}
              </p>
            </div>
            <select
              aria-label={t("aiTranslation.concurrencyTitle")}
              className='h-9 w-36 shrink-0 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring'
              id='settings-ai-translation-concurrency'
              onChange={(event) =>
                setAiTranslationConcurrency(Number(event.target.value))
              }
              value={settings.concurrency}>
              {Array.from(
                {
                  length:
                    MAX_AI_TRANSLATION_CONCURRENCY -
                    MIN_AI_TRANSLATION_CONCURRENCY +
                    1,
                },
                (_, index) => MIN_AI_TRANSLATION_CONCURRENCY + index,
              ).map((count) => (
                <option key={count} value={count}>
                  {t("aiTranslation.concurrencyOption", { count })}
                </option>
              ))}
            </select>
          </div>

          <div className='space-y-3 rounded-md border border-border/50 bg-muted/15 p-3'>
            <div>
              <p className='font-medium text-sm'>
                {t("aiTranslation.manageProviders")}
              </p>
              <p className='mt-0.5 text-muted-foreground text-xs'>
                {t("aiTranslation.manageProvidersDescription")}
              </p>
            </div>

            <div className='space-y-2'>
              {runtime.providers.map((provider) => {
                const isActive = provider.id === runtime.activeProviderId;
                const keyReady =
                  provider.authMode === "none" || provider.hasApiKey;
                const ready = keyReady && Boolean(provider.selectedModel);
                return (
                  <div
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background/60 px-3 py-2.5",
                      isActive && "border-primary/45 bg-primary/5",
                    )}
                    key={provider.id}>
                    <div className='min-w-0 flex-1'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <span
                          aria-hidden='true'
                          className={cn(
                            "h-2 w-2 rounded-full",
                            ready
                              ? "bg-emerald-400"
                              : keyReady
                                ? "bg-amber-400"
                                : "bg-red-500",
                          )}
                        />
                        <span className='font-medium text-sm'>
                          {provider.name}
                        </span>
                        <span
                          className={cn(
                            "text-xs",
                            ready ? "text-emerald-400" : "text-red-400",
                          )}>
                          {ready
                            ? t("aiTranslation.providerReady")
                            : keyReady
                              ? t("aiTranslation.providerNeedsModel")
                              : t("aiTranslation.providerNeedsKey")}
                        </span>
                        {isActive && (
                          <span className='rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary'>
                            {t("aiTranslation.activeProvider")}
                          </span>
                        )}
                      </div>
                      <p className='mt-1 truncate text-muted-foreground text-xs'>
                        {provider.selectedModel ?? t("aiTranslation.noModel")}
                        {" · "}
                        {provider.protocol === "anthropic"
                          ? t("aiTranslation.protocolAnthropic")
                          : t("aiTranslation.protocolOpenAI")}
                        {" · "}
                        {provider.baseUrl}
                      </p>
                    </div>
                    <div className='flex shrink-0 items-center gap-1.5'>
                      {!isActive && (
                        <Button
                          disabled={!ready}
                          onClick={() => void activateProvider(provider.id)}
                          size='sm'
                          type='button'
                          variant='secondary'>
                          {t("aiTranslation.useProvider")}
                        </Button>
                      )}
                      <Button
                        onClick={() => openEditProvider(provider)}
                        size='sm'
                        type='button'
                        variant='outline'>
                        {t("aiTranslation.editProvider")}
                      </Button>
                      <Button
                        aria-label={t("aiTranslation.deleteProvider")}
                        onClick={() => void deleteProvider(provider.id)}
                        size='sm'
                        type='button'
                        variant='ghost'>
                        <TrashIcon className='h-4 w-4' />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              className='flex w-full items-center justify-center gap-2 rounded-lg border border-border border-dashed bg-background/30 py-2.5 text-muted-foreground text-sm transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-foreground'
              onClick={openAddProvider}
              type='button'>
              <span aria-hidden='true' className='text-base leading-none'>
                +
              </span>
              {t("aiTranslation.addProvider")}
            </button>

            {editorOpen && (
              <div className='space-y-4 rounded-lg border border-primary/35 bg-background/70 p-4'>
                <div className='flex items-center justify-between gap-3'>
                  <p className='font-medium text-sm'>
                    {editingId
                      ? t("aiTranslation.editProviderTitle")
                      : t("aiTranslation.addProviderTitle")}
                  </p>
                  <button
                    className='text-muted-foreground text-xs hover:text-foreground'
                    onClick={resetEditor}
                    type='button'>
                    {t("aiTranslation.cancel")}
                  </button>
                </div>

                <div className='inline-flex rounded-md border border-border bg-muted/30 p-1'>
                  <button
                    className={cn(
                      "rounded px-3 py-1.5 text-xs transition-colors",
                      editorMode === "preset"
                        ? "bg-background font-medium text-foreground shadow-sm"
                        : "text-muted-foreground",
                    )}
                    onClick={() => switchEditorMode("preset")}
                    type='button'>
                    {t("aiTranslation.thirdPartyTab")}
                  </button>
                  <button
                    className={cn(
                      "rounded px-3 py-1.5 text-xs transition-colors",
                      editorMode === "custom"
                        ? "bg-background font-medium text-foreground shadow-sm"
                        : "text-muted-foreground",
                    )}
                    onClick={() => switchEditorMode("custom")}
                    type='button'>
                    {t("aiTranslation.customApiTab")}
                  </button>
                </div>

                {editorMode === "preset" ? (
                  <div className='space-y-1.5'>
                    <Label htmlFor='ai-provider-preset'>
                      {t("aiTranslation.providerLabel")}
                    </Label>
                    <select
                      className='h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring'
                      id='ai-provider-preset'
                      onChange={(event) => {
                        const preset = AI_PROVIDER_PRESETS.find(
                          (item) => item.id === event.target.value,
                        );
                        if (preset) applyPreset(preset);
                      }}
                      value={presetId}>
                      {AI_PROVIDER_PRESETS.filter(
                        (preset) => !presetIsCustom(preset),
                      ).map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>
                    {providerAccessNote && (
                      <p className='rounded-md border border-sky-500/20 bg-sky-500/5 px-2.5 py-2 text-sky-200/80 text-xs leading-relaxed'>
                        {providerAccessNote}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className='grid gap-3 sm:grid-cols-2'>
                    <div className='space-y-1.5'>
                      <Label htmlFor='ai-provider-name'>
                        {t("aiTranslation.customProviderName")}
                      </Label>
                      <Input
                        id='ai-provider-name'
                        onChange={(event) =>
                          setProviderName(event.target.value)
                        }
                        placeholder={t(
                          "aiTranslation.customProviderDefaultName",
                        )}
                        value={providerName}
                      />
                    </div>
                    <div className='space-y-1.5'>
                      <Label htmlFor='ai-provider-protocol'>
                        {t("aiTranslation.protocolLabel")}
                      </Label>
                      <select
                        className='h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring'
                        id='ai-provider-protocol'
                        onChange={(event) => {
                          const next = event.target.value as AiProviderProtocol;
                          setProtocol(next);
                          setAuthMode(
                            next === "anthropic" ? "x-api-key" : "bearer",
                          );
                        }}
                        value={protocol}>
                        <option value='openai'>
                          {t("aiTranslation.protocolOpenAI")}
                        </option>
                        <option value='anthropic'>
                          {t("aiTranslation.protocolAnthropic")}
                        </option>
                      </select>
                    </div>
                  </div>
                )}

                <div className='space-y-1.5'>
                  <Label htmlFor='ai-provider-base-url'>
                    {t("aiTranslation.apiUrlLabel")}
                  </Label>
                  <Input
                    autoComplete='off'
                    id='ai-provider-base-url'
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder={t("aiTranslation.apiUrlPlaceholder")}
                    spellCheck={false}
                    type='url'
                    value={baseUrl}
                  />
                  <p className='text-muted-foreground text-xs'>
                    {t("aiTranslation.apiUrlHint")}
                  </p>
                </div>

                <div className='space-y-1.5'>
                  <Label htmlFor='ai-provider-api-key'>
                    {t("aiTranslation.apiKeyLabel")}
                  </Label>
                  <div className='relative'>
                    <Input
                      autoComplete='new-password'
                      className='pr-10'
                      id='ai-provider-api-key'
                      onChange={(event) => setApiKey(event.target.value)}
                      placeholder={
                        editingProvider?.hasApiKey
                          ? t("aiTranslation.apiKeyReplacePlaceholder")
                          : authMode === "none"
                            ? t("aiTranslation.apiKeyLocalPlaceholder")
                            : t("aiTranslation.apiKeyPlaceholder")
                      }
                      spellCheck={false}
                      type={showKey ? "text" : "password"}
                      value={apiKey}
                    />
                    <button
                      aria-label={
                        showKey
                          ? t("aiTranslation.hideKey")
                          : t("aiTranslation.showKey")
                      }
                      className='absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground transition-colors hover:text-foreground'
                      onClick={() => setShowKey((value) => !value)}
                      tabIndex={-1}
                      type='button'>
                      {showKey ? (
                        <EyeSlashIcon className='h-4 w-4' />
                      ) : (
                        <EyeIcon className='h-4 w-4' />
                      )}
                    </button>
                  </div>
                </div>

                <details className='rounded-md border border-border/50 bg-muted/15 px-3 py-2'>
                  <summary className='cursor-pointer select-none text-muted-foreground text-xs'>
                    {t("aiTranslation.advancedSettings")}
                  </summary>
                  <div className='mt-3 grid gap-3 sm:grid-cols-2'>
                    <div className='space-y-1.5'>
                      <Label htmlFor='ai-provider-protocol-advanced'>
                        {t("aiTranslation.protocolLabel")}
                      </Label>
                      <select
                        className='h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring'
                        id='ai-provider-protocol-advanced'
                        onChange={(event) =>
                          setProtocol(event.target.value as AiProviderProtocol)
                        }
                        value={protocol}>
                        <option value='openai'>
                          {t("aiTranslation.protocolOpenAI")}
                        </option>
                        <option value='anthropic'>
                          {t("aiTranslation.protocolAnthropic")}
                        </option>
                      </select>
                    </div>
                    <div className='space-y-1.5'>
                      <Label htmlFor='ai-provider-auth-mode'>
                        {t("aiTranslation.authModeLabel")}
                      </Label>
                      <select
                        className='h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring'
                        id='ai-provider-auth-mode'
                        onChange={(event) =>
                          setAuthMode(event.target.value as AiProviderAuthMode)
                        }
                        value={authMode}>
                        <option value='bearer'>
                          {t("aiTranslation.authBearer")}
                        </option>
                        <option value='x-api-key'>
                          {t("aiTranslation.authXApiKey")}
                        </option>
                        <option value='api-key'>
                          {t("aiTranslation.authApiKey")}
                        </option>
                        <option value='none'>
                          {t("aiTranslation.authNone")}
                        </option>
                      </select>
                    </div>
                  </div>
                </details>

                <div className='space-y-2 border-border/50 border-t pt-3'>
                  <div className='flex items-center justify-between gap-3'>
                    <Label htmlFor={MODEL_SELECT_ID}>
                      {t("aiTranslation.modelSectionTitle")}
                    </Label>
                    <Button
                      disabled={fetchDisabled}
                      onClick={() => void fetchModels()}
                      size='sm'
                      type='button'
                      variant='outline'>
                      <ArrowClockwiseIcon
                        className={cn(
                          "h-4 w-4",
                          fetchingModels && "animate-spin",
                        )}
                      />
                      {fetchingModels
                        ? t("aiTranslation.fetchingModels")
                        : t("aiTranslation.fetchModels")}
                    </Button>
                  </div>
                  <p className='text-muted-foreground text-xs'>
                    {providerKeyReady
                      ? t("aiTranslation.modelsHint")
                      : t("aiTranslation.modelsNeedKey")}
                  </p>
                  <select
                    className='w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring'
                    id={MODEL_SELECT_ID}
                    onChange={(event) => setSelectedModel(event.target.value)}
                    size={Math.min(Math.max(modelOptions.length, 3), 7)}
                    value={selectedModel}>
                    {modelOptions.length === 0 && (
                      <option value=''>
                        {t("aiTranslation.noModelsAvailable")}
                      </option>
                    )}
                    {modelOptions.map((model) => (
                      <option key={model} value={model}>
                        {model}
                      </option>
                    ))}
                  </select>

                  <div className='flex flex-wrap items-center gap-2'>
                    <Input
                      aria-label={t("aiTranslation.manualModelLabel")}
                      className='min-w-0 flex-1'
                      onChange={(event) => setManualModel(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addManualModel();
                        }
                      }}
                      placeholder={t("aiTranslation.manualModelPlaceholder")}
                      spellCheck={false}
                      value={manualModel}
                    />
                    <Button
                      disabled={!manualModel.trim()}
                      onClick={addManualModel}
                      size='sm'
                      type='button'
                      variant='secondary'>
                      + {t("aiTranslation.addModel")}
                    </Button>
                  </div>
                </div>

                <div className='flex flex-wrap justify-end gap-2'>
                  <Button
                    disabled={savingProvider}
                    onClick={resetEditor}
                    size='sm'
                    type='button'
                    variant='outline'>
                    {t("aiTranslation.cancel")}
                  </Button>
                  <Button
                    disabled={saveDisabled}
                    onClick={() => void saveProvider()}
                    size='sm'
                    type='button'>
                    {savingProvider
                      ? t("aiTranslation.savingProvider")
                      : t("aiTranslation.saveProvider")}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {runtime.status === "error" && (
            <div className='space-y-1 rounded border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs'>
              <p className='text-destructive'>{t("aiTranslation.errorHint")}</p>
              {runtime.lastError && (
                <code className='block break-all text-muted-foreground'>
                  {runtime.lastError}
                </code>
              )}
            </div>
          )}

          {runtime.translated > 0 && (
            <p className='text-muted-foreground text-xs'>
              {t("aiTranslation.progress", { count: runtime.translated })}
              {configuredProviders.length > 0
                ? ` · ${t("aiTranslation.providerCount", {
                    count: configuredProviders.length,
                  })}`
                : ""}
            </p>
          )}

          <div className='flex flex-wrap gap-2'>
            <Button
              disabled={!hasUsableProvider}
              onClick={() =>
                setAiTranslationShowOriginal(!settings.showOriginal)
              }
              size='sm'
              type='button'
              variant='outline'>
              {settings.showOriginal ? (
                <EyeIcon className='h-4 w-4' />
              ) : (
                <EyeSlashIcon className='h-4 w-4' />
              )}
              {settings.showOriginal
                ? t("aiTranslation.showTranslated")
                : t("aiTranslation.showOriginal")}
            </Button>
            <Button
              disabled={
                !hasUsableProvider ||
                settings.showOriginal ||
                runtime.status === "checking" ||
                runtime.status === "translating"
              }
              onClick={() => aiTranslationController.rescan()}
              size='sm'
              type='button'
              variant='outline'>
              <ArrowClockwiseIcon className='h-4 w-4' />
              {t("aiTranslation.rescan")}
            </Button>
            <Button
              onClick={() => {
                aiTranslationController.clearCache();
                toast.success(t("aiTranslation.cacheCleared"));
              }}
              size='sm'
              type='button'
              variant='ghost'>
              <TrashIcon className='h-4 w-4' />
              {t("aiTranslation.clearCache")}
            </Button>
          </div>

          <div className='border-border/50 border-t pt-3'>
            <p className='font-medium text-xs'>
              {t("aiTranslation.scopeTitle")}
            </p>
            <p className='mt-1 text-muted-foreground text-xs leading-relaxed'>
              {t("aiTranslation.scope")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
