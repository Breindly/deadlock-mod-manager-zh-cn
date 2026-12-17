use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::errors::Error;
use crate::proxy::build_http_client;

const CONFIG_VERSION: u32 = 2;
const CONFIG_DIRECTORY: &str = "dev.stormix.deadlock-mod-manager";
const CONFIG_FILE: &str = "ai-translation.json";
const DEFAULT_PROVIDER_ID: &str = "opencode-go";
const DEFAULT_PROVIDER_NAME: &str = "OpenCode Go";
const DEFAULT_BASE_URL: &str = "https://opencode.ai/inference/go/openai/v1";
const DEFAULT_MODEL: &str = "deepseek-v4.1-flash";
const MAX_API_KEY_CHARS: usize = 512;
const MAX_API_URL_CHARS: usize = 2_048;
const MAX_MODEL_ID_CHARS: usize = 240;
const MAX_ITEMS: usize = 40;
const MAX_ITEM_CHARS: usize = 6_000;
const MAX_BATCH_CHARS: usize = 18_000;

const SYSTEM_PROMPT: &str = r#"You translate visible text in the Deadlock Mod Manager desktop app into Simplified Chinese (zh-CN).

Translate each value naturally and concisely for a software UI. Mod titles, descriptions, changelogs, author text, notifications, and error messages can contain informal wording. Preserve meaning, tone, and level of detail. Do not add explanations or omit content.

Keep unchanged:
- Product and service names: Deadlock, Steam, GameBanana, Discord, GitHub, Windows, Linux.
- Technical identifiers: file paths, URLs, email addresses, version numbers, VPK/file names, console commands, and code.
- Placeholders such as {{name}}, %s, and $VARIABLE.
- Formatting punctuation, arrows, bullets, and line breaks when present.

Use natural Simplified Chinese UI terminology:
- mod = 模组
- profile = 配置档案
- launch = 启动
- backup = 备份
- skin = 英雄皮肤
- crosshair = 准星
- settings = 设置
- calendar dates and relative times = natural Chinese format (for example, Dec 15, 2026 → 2026年12月15日)

Return one valid JSON object only. Its keys must exactly match the input keys, and every value must be a non-empty string."#;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ApiProtocol {
  OpenAi,
  Anthropic,
}

impl ApiProtocol {
  fn parse(raw: &str) -> Result<Self, Error> {
    match raw.trim().to_ascii_lowercase().as_str() {
      "openai" => Ok(Self::OpenAi),
      "anthropic" => Ok(Self::Anthropic),
      _ => Err(Error::InvalidInput(
        "Unsupported API protocol. Choose OpenAI-compatible or Anthropic.".to_owned(),
      )),
    }
  }

  fn as_str(self) -> &'static str {
    match self {
      Self::OpenAi => "openai",
      Self::Anthropic => "anthropic",
    }
  }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AuthMode {
  Bearer,
  XApiKey,
  ApiKey,
  None,
}

impl AuthMode {
  fn parse(raw: &str) -> Result<Self, Error> {
    match raw.trim().to_ascii_lowercase().as_str() {
      "bearer" => Ok(Self::Bearer),
      "x-api-key" | "xapikey" => Ok(Self::XApiKey),
      "api-key" | "apikey" => Ok(Self::ApiKey),
      "none" => Ok(Self::None),
      _ => Err(Error::InvalidInput(
        "Unsupported authentication mode".to_owned(),
      )),
    }
  }

  fn as_str(self) -> &'static str {
    match self {
      Self::Bearer => "bearer",
      Self::XApiKey => "x-api-key",
      Self::ApiKey => "api-key",
      Self::None => "none",
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProviderConfig {
  id: String,
  name: String,
  #[serde(default = "default_protocol")]
  protocol: String,
  #[serde(default)]
  base_url: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  api_key: Option<String>,
  #[serde(default = "default_auth_mode")]
  auth_mode: String,
  #[serde(default)]
  models: Vec<String>,
  #[serde(default)]
  selected_model: Option<String>,
}

fn default_protocol() -> String {
  ApiProtocol::OpenAi.as_str().to_owned()
}

fn default_auth_mode() -> String {
  AuthMode::Bearer.as_str().to_owned()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiTranslationConfig {
  #[serde(default)]
  version: u32,
  #[serde(default)]
  active_provider_id: Option<String>,
  #[serde(default)]
  providers: Vec<ProviderConfig>,
  // Version 1 files stored these fields at the top level. They are migrated in
  // memory and never serialized into version 2 files.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  api_key: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  api_url: Option<String>,
}

impl AiTranslationConfig {
  fn default_opencode() -> Self {
    Self {
      version: CONFIG_VERSION,
      active_provider_id: Some(DEFAULT_PROVIDER_ID.to_owned()),
      providers: vec![ProviderConfig {
        id: DEFAULT_PROVIDER_ID.to_owned(),
        name: DEFAULT_PROVIDER_NAME.to_owned(),
        protocol: ApiProtocol::OpenAi.as_str().to_owned(),
        base_url: DEFAULT_BASE_URL.to_owned(),
        api_key: None,
        auth_mode: AuthMode::Bearer.as_str().to_owned(),
        models: vec![DEFAULT_MODEL.to_owned()],
        selected_model: Some(DEFAULT_MODEL.to_owned()),
      }],
      api_key: None,
      api_url: None,
    }
  }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProviderView {
  pub id: String,
  pub name: String,
  pub protocol: String,
  pub base_url: String,
  pub auth_mode: String,
  pub has_api_key: bool,
  pub models: Vec<String>,
  pub selected_model: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTranslationStatus {
  pub configured: bool,
  pub model: String,
  pub api_url: Option<String>,
  pub active_provider_id: Option<String>,
  pub providers: Vec<AiProviderView>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAiProviderRequest {
  pub id: String,
  pub name: String,
  pub protocol: String,
  pub base_url: String,
  pub auth_mode: String,
  #[serde(default)]
  pub api_key: Option<String>,
  #[serde(default)]
  pub clear_api_key: bool,
  #[serde(default)]
  pub models: Vec<String>,
  pub selected_model: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchAiModelsRequest {
  #[serde(default)]
  pub provider_id: Option<String>,
  pub protocol: String,
  pub base_url: String,
  pub auth_mode: String,
  #[serde(default)]
  pub api_key: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchAiModelsResponse {
  pub models: Vec<String>,
}

#[derive(Debug, Clone)]
struct RuntimeAiTranslationConfig {
  protocol: ApiProtocol,
  auth_mode: AuthMode,
  api_key: Option<String>,
  endpoint: String,
  model: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationItem {
  pub id: String,
  pub text: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslateTextsRequest {
  pub items: Vec<TranslationItem>,
  pub target_language: String,
  pub session_id: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslateTextsResponse {
  pub translations: BTreeMap<String, String>,
  pub model: String,
}

fn config_path() -> Result<PathBuf, Error> {
  let base = dirs::config_dir().ok_or_else(|| {
    Error::InvalidInput("AI translation configuration directory is unavailable".to_owned())
  })?;
  Ok(base.join(CONFIG_DIRECTORY).join(CONFIG_FILE))
}

fn validate_api_key(raw: &str) -> Result<String, Error> {
  let key = raw.trim();
  if key.is_empty() {
    return Err(Error::InvalidInput("API key is empty".to_owned()));
  }
  if key.chars().count() > MAX_API_KEY_CHARS {
    return Err(Error::InvalidInput(format!(
      "API key must contain at most {MAX_API_KEY_CHARS} characters"
    )));
  }
  if !key.bytes().all(|byte| byte.is_ascii_graphic()) {
    return Err(Error::InvalidInput(
      "API key must contain only printable ASCII characters without spaces".to_owned(),
    ));
  }
  Ok(key.to_owned())
}

fn normalize_base_url(raw: &str) -> Result<String, Error> {
  let candidate = raw.trim();
  if candidate.is_empty() {
    return Err(Error::InvalidInput("API address is required".to_owned()));
  }
  if candidate.chars().count() > MAX_API_URL_CHARS {
    return Err(Error::InvalidInput(format!(
      "API address must contain at most {MAX_API_URL_CHARS} characters"
    )));
  }
  let url = reqwest::Url::parse(candidate)
    .map_err(|_| Error::InvalidInput("API address must be a valid URL".to_owned()))?;
  let local_http =
    url.scheme() == "http" && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "::1"));
  if url.scheme() != "https" && !local_http {
    return Err(Error::InvalidInput(
      "API address must use HTTPS (HTTP is allowed only for localhost)".to_owned(),
    ));
  }
  if !url.username().is_empty() || url.password().is_some() {
    return Err(Error::InvalidInput(
      "API address must not contain embedded credentials".to_owned(),
    ));
  }
  if url.fragment().is_some() {
    return Err(Error::InvalidInput(
      "API address must not contain a URL fragment".to_owned(),
    ));
  }
  Ok(url.to_string())
}

fn validate_provider_id(raw: &str) -> Result<String, Error> {
  let id = raw.trim();
  if id.is_empty()
    || id.len() > 64
    || !id
      .chars()
      .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
  {
    return Err(Error::InvalidInput(
      "Provider ID must contain 1-64 letters, digits, hyphens, or underscores".to_owned(),
    ));
  }
  Ok(id.to_owned())
}

fn validate_provider_name(raw: &str) -> Result<String, Error> {
  let name = raw.trim();
  if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
    return Err(Error::InvalidInput(
      "Provider name must contain 1-80 printable characters".to_owned(),
    ));
  }
  Ok(name.to_owned())
}

fn validate_model_id(raw: &str) -> Result<String, Error> {
  let model = raw.trim();
  if model.is_empty()
    || model.chars().count() > MAX_MODEL_ID_CHARS
    || model.chars().any(char::is_control)
  {
    return Err(Error::InvalidInput(
      "Model ID must contain 1-240 printable characters".to_owned(),
    ));
  }
  Ok(model.to_owned())
}

fn normalize_model_list(models: &[String], selected: &str) -> Result<Vec<String>, Error> {
  let mut seen = HashSet::new();
  let mut normalized = Vec::new();
  for raw in models {
    let model = validate_model_id(raw)?;
    if seen.insert(model.clone()) {
      normalized.push(model);
    }
    if normalized.len() > 500 {
      break;
    }
  }
  if seen.insert(selected.to_owned()) {
    normalized.push(selected.to_owned());
  }
  Ok(normalized)
}

fn migrate_config(config: &mut AiTranslationConfig) {
  if config.version >= CONFIG_VERSION {
    return;
  }

  let legacy_key = config
    .api_key
    .take()
    .map(|value| value.trim().to_owned())
    .filter(|value| !value.is_empty());
  let legacy_url = config.api_url.take();
  let mut defaults = AiTranslationConfig::default_opencode();
  let mut provider = defaults.providers.remove(0);
  if let Some(url) = legacy_url.as_deref() {
    if let Ok(normalized) = normalize_base_url(url) {
      provider.base_url = normalized;
    }
  }
  provider.api_key = legacy_key;
  provider.models = vec![DEFAULT_MODEL.to_owned()];
  provider.selected_model = Some(DEFAULT_MODEL.to_owned());
  config.version = CONFIG_VERSION;
  config.providers = vec![provider];
  config.active_provider_id = Some(DEFAULT_PROVIDER_ID.to_owned());
}

fn load_config() -> Result<AiTranslationConfig, Error> {
  let path = config_path()?;
  let raw = match fs::read_to_string(&path) {
    Ok(raw) => raw,
    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
      return Ok(AiTranslationConfig::default_opencode());
    }
    Err(error) => return Err(error.into()),
  };
  let mut config = serde_json::from_str::<AiTranslationConfig>(&raw)
    .map_err(|_| Error::InvalidInput("Saved AI translation configuration is invalid".to_owned()))?;
  migrate_config(&mut config);
  Ok(config)
}

fn persist_config(config: &mut AiTranslationConfig) -> Result<(), Error> {
  config.version = CONFIG_VERSION;
  config.api_key = None;
  config.api_url = None;
  let path = config_path()?;
  let directory = path
    .parent()
    .ok_or_else(|| Error::InvalidInput("Invalid AI configuration path".to_owned()))?;
  fs::create_dir_all(directory)?;
  let encoded = serde_json::to_vec_pretty(config)
    .map_err(|_| Error::InvalidInput("Could not encode AI configuration".to_owned()))?;
  fs::write(path, encoded)?;
  Ok(())
}

fn provider_has_usable_key(provider: &ProviderConfig) -> bool {
  let auth = AuthMode::parse(&provider.auth_mode).unwrap_or(AuthMode::Bearer);
  auth == AuthMode::None
    || provider
      .api_key
      .as_deref()
      .and_then(|value| validate_api_key(value).ok())
      .is_some()
}

fn provider_is_ready(provider: &ProviderConfig) -> bool {
  provider_has_usable_key(provider)
    && ApiProtocol::parse(&provider.protocol).is_ok()
    && normalize_base_url(&provider.base_url).is_ok()
    && provider
      .selected_model
      .as_deref()
      .and_then(|value| validate_model_id(value).ok())
      .is_some()
}

fn provider_view(provider: &ProviderConfig) -> AiProviderView {
  AiProviderView {
    id: provider.id.clone(),
    name: provider.name.clone(),
    protocol: ApiProtocol::parse(&provider.protocol)
      .unwrap_or(ApiProtocol::OpenAi)
      .as_str()
      .to_owned(),
    base_url: provider.base_url.clone(),
    auth_mode: AuthMode::parse(&provider.auth_mode)
      .unwrap_or(AuthMode::Bearer)
      .as_str()
      .to_owned(),
    has_api_key: provider
      .api_key
      .as_deref()
      .and_then(|value| validate_api_key(value).ok())
      .is_some(),
    models: provider.models.clone(),
    selected_model: provider.selected_model.clone(),
  }
}

fn build_status(config: &AiTranslationConfig) -> AiTranslationStatus {
  let active = config
    .active_provider_id
    .as_deref()
    .and_then(|id| config.providers.iter().find(|provider| provider.id == id));
  let configured = active.is_some_and(provider_is_ready);
  AiTranslationStatus {
    configured,
    model: active
      .and_then(|provider| provider.selected_model.clone())
      .unwrap_or_default(),
    api_url: active.map(|provider| provider.base_url.clone()),
    active_provider_id: active.map(|provider| provider.id.clone()),
    providers: config.providers.iter().map(provider_view).collect(),
  }
}

fn load_runtime_config() -> Result<RuntimeAiTranslationConfig, Error> {
  let config = load_config()?;
  let provider = config
    .active_provider_id
    .as_deref()
    .and_then(|id| config.providers.iter().find(|provider| provider.id == id))
    .ok_or_else(|| {
      Error::Network("No AI model provider is selected. Add or select a provider.".to_owned())
    })?;
  let protocol = ApiProtocol::parse(&provider.protocol)?;
  let auth_mode = AuthMode::parse(&provider.auth_mode)?;
  let api_key = if auth_mode == AuthMode::None {
    None
  } else {
    Some(validate_api_key(provider.api_key.as_deref().ok_or_else(
      || Error::Network("The selected AI provider has no API key configured".to_owned()),
    )?)?)
  };
  let model =
    validate_model_id(provider.selected_model.as_deref().ok_or_else(|| {
      Error::Network("The selected AI provider has no model selected".to_owned())
    })?)?;
  let base_url = normalize_base_url(&provider.base_url)?;
  let endpoint = chat_endpoint(&base_url, protocol)?;
  Ok(RuntimeAiTranslationConfig {
    protocol,
    auth_mode,
    api_key,
    endpoint,
    model,
  })
}

fn resolve_endpoint(base_url: &str, suffix: &str, terminal: &str) -> Result<String, Error> {
  let mut url = reqwest::Url::parse(base_url)
    .map_err(|_| Error::InvalidInput("API address is not a valid URL".to_owned()))?;
  let current = url.path().trim_end_matches('/').to_owned();
  if !current.ends_with(terminal) {
    url.set_path(&format!("{current}{suffix}"));
  }
  Ok(url.to_string())
}

fn chat_endpoint(base_url: &str, protocol: ApiProtocol) -> Result<String, Error> {
  match protocol {
    ApiProtocol::OpenAi => resolve_endpoint(base_url, "/chat/completions", "/chat/completions"),
    ApiProtocol::Anthropic => resolve_endpoint(base_url, "/messages", "/messages"),
  }
}

fn models_endpoint(base_url: &str, protocol: ApiProtocol) -> Result<String, Error> {
  let mut url = reqwest::Url::parse(base_url)
    .map_err(|_| Error::InvalidInput("API address is not a valid URL".to_owned()))?;
  let mut current = url.path().trim_end_matches('/').to_owned();
  let terminal = match protocol {
    ApiProtocol::OpenAi => "/chat/completions",
    ApiProtocol::Anthropic => "/messages",
  };
  if let Some(base) = current.strip_suffix(terminal) {
    current = base.trim_end_matches('/').to_owned();
  }
  url.set_path(&format!("{current}/models"));
  Ok(url.to_string())
}

fn is_opencode_endpoint(url: &str) -> bool {
  reqwest::Url::parse(url)
    .ok()
    .and_then(|value| value.host_str().map(str::to_owned))
    .is_some_and(|host| host == "opencode.ai" || host.ends_with(".opencode.ai"))
}

#[tauri::command]
pub fn get_ai_translation_status() -> Result<AiTranslationStatus, Error> {
  Ok(build_status(&load_config()?))
}

#[tauri::command]
pub fn save_ai_provider(request: SaveAiProviderRequest) -> Result<AiTranslationStatus, Error> {
  let id = validate_provider_id(&request.id)?;
  let name = validate_provider_name(&request.name)?;
  let protocol = ApiProtocol::parse(&request.protocol)?;
  let base_url = normalize_base_url(&request.base_url)?;
  let auth_mode = AuthMode::parse(&request.auth_mode)?;
  let selected_model = validate_model_id(&request.selected_model)?;
  let models = normalize_model_list(&request.models, &selected_model)?;
  let mut config = load_config()?;
  let existing_index = config
    .providers
    .iter()
    .position(|provider| provider.id == id);
  let existing_key = existing_index.and_then(|index| config.providers[index].api_key.clone());
  let supplied_key = request
    .api_key
    .as_deref()
    .map(str::trim)
    .filter(|value| !value.is_empty())
    .map(validate_api_key)
    .transpose()?;
  let api_key = if request.clear_api_key {
    None
  } else if supplied_key.is_some() {
    supplied_key
  } else {
    existing_key
  };
  let provider = ProviderConfig {
    id: id.clone(),
    name,
    protocol: protocol.as_str().to_owned(),
    base_url,
    api_key,
    auth_mode: auth_mode.as_str().to_owned(),
    models,
    selected_model: Some(selected_model),
  };
  if let Some(index) = existing_index {
    config.providers[index] = provider;
  } else {
    config.providers.push(provider);
  }
  config.active_provider_id = Some(id);
  persist_config(&mut config)?;
  log::info!("[AiTranslation] Saved AI provider configuration");
  Ok(build_status(&config))
}

#[tauri::command]
pub fn activate_ai_provider(id: String) -> Result<AiTranslationStatus, Error> {
  let id = validate_provider_id(&id)?;
  let mut config = load_config()?;
  if !config.providers.iter().any(|provider| provider.id == id) {
    return Err(Error::InvalidInput("AI provider not found".to_owned()));
  }
  config.active_provider_id = Some(id);
  persist_config(&mut config)?;
  Ok(build_status(&config))
}

#[tauri::command]
pub fn delete_ai_provider(id: String) -> Result<AiTranslationStatus, Error> {
  let id = validate_provider_id(&id)?;
  let mut config = load_config()?;
  let before = config.providers.len();
  config.providers.retain(|provider| provider.id != id);
  if config.providers.len() == before {
    return Err(Error::InvalidInput("AI provider not found".to_owned()));
  }
  if config.active_provider_id.as_deref() == Some(id.as_str()) {
    config.active_provider_id = config
      .providers
      .iter()
      .find(|provider| provider_is_ready(provider))
      .or_else(|| config.providers.first())
      .map(|provider| provider.id.clone());
  }
  persist_config(&mut config)?;
  Ok(build_status(&config))
}

fn service_error_detail(body: &str) -> String {
  let detail = serde_json::from_str::<Value>(body)
    .ok()
    .and_then(|value| {
      value
        .pointer("/error/message")
        .and_then(Value::as_str)
        .or_else(|| value.get("error").and_then(Value::as_str))
        .or_else(|| value.get("message").and_then(Value::as_str))
        .map(str::to_owned)
    })
    .unwrap_or_else(|| body.trim().to_owned());
  let shortened: String = detail.chars().take(260).collect();
  if shortened.is_empty() {
    String::new()
  } else {
    format!(": {shortened}")
  }
}

fn apply_auth(
  mut request: reqwest::RequestBuilder,
  auth_mode: AuthMode,
  api_key: Option<&str>,
) -> Result<reqwest::RequestBuilder, Error> {
  if auth_mode == AuthMode::None {
    return Ok(request);
  }
  let key = api_key.ok_or_else(|| Error::InvalidInput("API key is required".to_owned()))?;
  request = match auth_mode {
    AuthMode::Bearer => request.bearer_auth(key),
    AuthMode::XApiKey => request.header("x-api-key", key),
    AuthMode::ApiKey => request.header("api-key", key),
    AuthMode::None => request,
  };
  Ok(request)
}

fn extract_model_ids(value: &Value) -> Vec<String> {
  let array = value
    .get("data")
    .and_then(Value::as_array)
    .or_else(|| value.get("models").and_then(Value::as_array))
    .or_else(|| value.as_array());
  let mut models = Vec::new();
  if let Some(entries) = array {
    for entry in entries {
      let id = entry
        .as_str()
        .or_else(|| entry.get("id").and_then(Value::as_str))
        .or_else(|| entry.get("name").and_then(Value::as_str))
        .or_else(|| entry.get("model").and_then(Value::as_str));
      if let Some(id) = id {
        let trimmed = id.trim();
        if !trimmed.is_empty() && trimmed.chars().count() <= MAX_MODEL_ID_CHARS {
          models.push(trimmed.to_owned());
        }
      }
      if models.len() >= 1_000 {
        break;
      }
    }
  }
  models.sort_by_key(|model| model.to_ascii_lowercase());
  models.dedup();
  models
}

#[tauri::command]
pub async fn fetch_ai_models(
  request: FetchAiModelsRequest,
) -> Result<FetchAiModelsResponse, Error> {
  let protocol = ApiProtocol::parse(&request.protocol)?;
  let auth_mode = AuthMode::parse(&request.auth_mode)?;
  let base_url = normalize_base_url(&request.base_url)?;
  let endpoint = models_endpoint(&base_url, protocol)?;
  let supplied_key = request
    .api_key
    .as_deref()
    .map(str::trim)
    .filter(|value| !value.is_empty())
    .map(validate_api_key)
    .transpose()?;
  let api_key = if auth_mode == AuthMode::None {
    None
  } else if supplied_key.is_some() {
    supplied_key
  } else {
    let config = load_config()?;
    request
      .provider_id
      .as_deref()
      .and_then(|id| config.providers.iter().find(|provider| provider.id == id))
      .and_then(|provider| provider.api_key.clone())
      .map(|value| validate_api_key(&value))
      .transpose()?
  };
  if auth_mode != AuthMode::None && api_key.is_none() {
    return Err(Error::InvalidInput(
      "Enter an API key before fetching models".to_owned(),
    ));
  }

  let client = build_http_client(|builder| {
    builder
      .connect_timeout(Duration::from_secs(15))
      .timeout(Duration::from_secs(30))
      .redirect(reqwest::redirect::Policy::none())
  })?;
  let mut builder = client
    .get(&endpoint)
    .header(reqwest::header::ACCEPT, "application/json")
    .header(
      reqwest::header::USER_AGENT,
      if is_opencode_endpoint(&endpoint) {
        "DeadlockModManager-AI-Translator/1.0"
      } else {
        "DeadlockModManager/2.3.0"
      },
    );
  if protocol == ApiProtocol::Anthropic {
    builder = builder.header("anthropic-version", "2023-06-01");
  }
  if is_opencode_endpoint(&endpoint) {
    builder = builder.header("x-opencode-session", "dmm-model-discovery");
  }
  let response = apply_auth(builder, auth_mode, api_key.as_deref())?
    .send()
    .await
    .map_err(|error| Error::Network(format!("Could not fetch models: {error}")))?;
  let status = response.status();
  let body = response
    .text()
    .await
    .map_err(|error| Error::Network(format!("Could not read models response: {error}")))?;
  if !status.is_success() {
    return Err(Error::Network(format!(
      "Model discovery failed (HTTP {}){}",
      status.as_u16(),
      service_error_detail(&body)
    )));
  }
  let value = serde_json::from_str::<Value>(&body)
    .map_err(|error| Error::Network(format!("Invalid models response: {error}")))?;
  let models = extract_model_ids(&value);
  if models.is_empty() {
    return Err(Error::Network(
      "The provider returned no models. Add a model ID manually.".to_owned(),
    ));
  }
  Ok(FetchAiModelsResponse { models })
}

fn validate_request(request: &TranslateTextsRequest) -> Result<(), Error> {
  if request.target_language != "zh-CN" {
    return Err(Error::InvalidInput(
      "AI translation currently supports only zh-CN".to_owned(),
    ));
  }
  if request.items.is_empty() {
    return Err(Error::InvalidInput(
      "At least one text item is required".to_owned(),
    ));
  }
  if request.items.len() > MAX_ITEMS {
    return Err(Error::InvalidInput(format!(
      "At most {MAX_ITEMS} text items can be translated at once"
    )));
  }
  if request.session_id.is_empty()
    || request.session_id.len() > 96
    || !request
      .session_id
      .chars()
      .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
  {
    return Err(Error::InvalidInput(
      "Translation session ID is invalid".to_owned(),
    ));
  }

  let mut ids = HashSet::with_capacity(request.items.len());
  let mut total_chars = 0usize;
  for item in &request.items {
    if item.id.is_empty()
      || item.id.len() > 32
      || !item
        .id
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
      return Err(Error::InvalidInput(
        "Translation item ID is invalid".to_owned(),
      ));
    }
    if !ids.insert(item.id.as_str()) {
      return Err(Error::InvalidInput(format!(
        "Duplicate translation item ID: {}",
        item.id
      )));
    }
    let chars = item.text.chars().count();
    if chars == 0 || chars > MAX_ITEM_CHARS {
      return Err(Error::InvalidInput(format!(
        "Each text item must contain between 1 and {MAX_ITEM_CHARS} characters"
      )));
    }
    total_chars += chars;
    if total_chars > MAX_BATCH_CHARS {
      return Err(Error::InvalidInput(format!(
        "A translation batch cannot exceed {MAX_BATCH_CHARS} characters"
      )));
    }
  }
  Ok(())
}

fn user_prompt(items: &[TranslationItem]) -> Result<String, Error> {
  let payload = items
    .iter()
    .map(|item| (item.id.as_str(), item.text.as_str()))
    .collect::<BTreeMap<_, _>>();
  let encoded = serde_json::to_string(&payload)
    .map_err(|error| Error::InvalidInput(format!("Could not encode translation input: {error}")))?;
  Ok(format!(
    "Translate these interface strings. Preserve every key exactly:\n{encoded}"
  ))
}

fn strip_code_fence(content: &str) -> &str {
  let trimmed = content.trim();
  let without_opening = trimmed
    .strip_prefix("```json")
    .or_else(|| trimmed.strip_prefix("```JSON"))
    .or_else(|| trimmed.strip_prefix("```"))
    .unwrap_or(trimmed)
    .trim_start();
  without_opening
    .strip_suffix("```")
    .unwrap_or(without_opening)
    .trim()
}

fn parse_model_output(
  content: &str,
  items: &[TranslationItem],
) -> Result<BTreeMap<String, String>, Error> {
  let cleaned = strip_code_fence(content);
  let first = cleaned.find('{');
  let last = cleaned.rfind('}');
  let Some((first, last)) = first.zip(last) else {
    return Err(Error::Network(
      "AI provider returned no JSON translation object".to_owned(),
    ));
  };
  if last <= first {
    return Err(Error::Network(
      "AI provider returned an invalid translation object".to_owned(),
    ));
  }
  let parsed =
    serde_json::from_str::<BTreeMap<String, String>>(&cleaned[first..=last]).map_err(|error| {
      Error::Network(format!(
        "Invalid translation JSON from the selected model: {error}"
      ))
    })?;

  let requested = items
    .iter()
    .map(|item| item.id.as_str())
    .collect::<HashSet<_>>();
  let mut translations = BTreeMap::new();
  for item in items {
    let translation = parsed
      .get(&item.id)
      .map(|value| value.trim())
      .filter(|value| !value.is_empty())
      .unwrap_or(item.text.as_str());
    translations.insert(item.id.clone(), translation.to_owned());
  }
  let missing = requested
    .into_iter()
    .filter(|id| {
      !parsed
        .get(*id)
        .is_some_and(|value| !value.trim().is_empty())
    })
    .count();
  if missing > 0 {
    log::warn!(
      "[AiTranslation] Model omitted {missing} of {} translations; using source text for those items",
      items.len()
    );
  }
  Ok(translations)
}

fn openai_message_content(content: &Value) -> Option<String> {
  if let Some(text) = content.as_str().filter(|value| !value.trim().is_empty()) {
    return Some(text.to_owned());
  }
  let parts = content.as_array()?;
  let joined = parts
    .iter()
    .filter_map(|part| {
      part
        .as_str()
        .or_else(|| part.get("text").and_then(Value::as_str))
        .or_else(|| part.pointer("/text/value").and_then(Value::as_str))
    })
    .collect::<Vec<_>>()
    .join("");
  (!joined.trim().is_empty()).then_some(joined)
}

fn completion_content(body: &str, protocol: ApiProtocol) -> Result<String, Error> {
  let value = serde_json::from_str::<Value>(body)
    .map_err(|error| Error::Network(format!("Invalid AI response: {error}")))?;
  match protocol {
    ApiProtocol::Anthropic => {
      let text = value
        .get("content")
        .and_then(Value::as_array)
        .map(|blocks| {
          blocks
            .iter()
            .filter(|block| block.get("type").and_then(Value::as_str) == Some("text"))
            .filter_map(|block| block.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("")
        })
        .filter(|text| !text.trim().is_empty());
      text.ok_or_else(|| Error::Network("Anthropic returned no text content".to_owned()))
    }
    ApiProtocol::OpenAi => {
      if let Some(text) = value
        .get("output_text")
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty())
      {
        return Ok(text.to_owned());
      }
      let choice = value
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .ok_or_else(|| Error::Network("AI response contained no choices".to_owned()))?;
      let text = choice
        .get("message")
        .and_then(|message| message.get("content"))
        .and_then(openai_message_content)
        .or_else(|| {
          choice
            .get("text")
            .and_then(Value::as_str)
            .filter(|text| !text.trim().is_empty())
            .map(str::to_owned)
        });
      text.ok_or_else(|| {
        let reason = choice
          .get("finish_reason")
          .and_then(Value::as_str)
          .unwrap_or("unknown");
        Error::Network(format!(
          "AI provider returned no translation content (finish reason: {reason})"
        ))
      })
    }
  }
}

async fn translate_texts_with_config(
  request: TranslateTextsRequest,
  config: RuntimeAiTranslationConfig,
) -> Result<TranslateTextsResponse, Error> {
  validate_request(&request)?;
  let user_content = user_prompt(&request.items)?;
  let client = build_http_client(|builder| {
    builder
      .connect_timeout(Duration::from_secs(15))
      .timeout(Duration::from_secs(120))
      .redirect(reqwest::redirect::Policy::none())
  })?;
  let is_opencode = is_opencode_endpoint(&config.endpoint);
  let payload = match config.protocol {
    ApiProtocol::OpenAi if is_opencode => json!({
      "model": config.model,
      "messages": [
        { "role": "system", "content": SYSTEM_PROMPT },
        { "role": "user", "content": user_content },
      ],
      "response_format": { "type": "json_object" },
      "reasoning_effort": "low",
      "temperature": 0.2,
      "max_tokens": 12000,
    }),
    ApiProtocol::OpenAi => json!({
      "model": config.model,
      "messages": [
        { "role": "system", "content": SYSTEM_PROMPT },
        { "role": "user", "content": user_content },
      ],
    }),
    ApiProtocol::Anthropic => json!({
      "model": config.model,
      "max_tokens": 12000,
      "system": SYSTEM_PROMPT,
      "messages": [
        { "role": "user", "content": user_content },
      ],
    }),
  };
  let mut builder = client
    .post(&config.endpoint)
    .header(reqwest::header::CONTENT_TYPE, "application/json")
    .header(reqwest::header::ACCEPT, "application/json")
    .header(
      reqwest::header::USER_AGENT,
      if is_opencode {
        "DeadlockModManager-AI-Translator/1.0"
      } else {
        "DeadlockModManager/2.3.0"
      },
    );
  if config.protocol == ApiProtocol::Anthropic {
    builder = builder.header("anthropic-version", "2023-06-01");
  }
  if is_opencode {
    builder = builder.header("x-opencode-session", &request.session_id);
  }
  let started = Instant::now();
  let response = apply_auth(builder, config.auth_mode, config.api_key.as_deref())?
    .json(&payload)
    .send()
    .await
    .map_err(|error| Error::Network(format!("AI translation request failed: {error}")))?;
  let status = response.status();
  let body = response
    .text()
    .await
    .map_err(|error| Error::Network(format!("Could not read AI response: {error}")))?;
  if !status.is_success() {
    log::warn!(
      "[AiTranslation] Provider returned HTTP {} for {} item(s)",
      status.as_u16(),
      request.items.len()
    );
    return Err(Error::Network(format!(
      "AI translation request failed (HTTP {}){}",
      status.as_u16(),
      service_error_detail(&body)
    )));
  }

  let content = completion_content(&body, config.protocol)?;
  let translations = parse_model_output(&content, &request.items)?;
  log::debug!(
    "[AiTranslation] Translated {} item(s) with model {} in {} ms",
    request.items.len(),
    config.model,
    started.elapsed().as_millis()
  );
  Ok(TranslateTextsResponse {
    translations,
    model: config.model,
  })
}

#[tauri::command]
pub async fn translate_texts(
  request: TranslateTextsRequest,
) -> Result<TranslateTextsResponse, Error> {
  let config = load_runtime_config()?;
  translate_texts_with_config(request, config).await
}

#[cfg(test)]
mod tests {
  use super::{
    AiTranslationConfig, ApiProtocol, AuthMode, DEFAULT_MODEL, RuntimeAiTranslationConfig,
    TranslateTextsRequest, TranslationItem, chat_endpoint, completion_content, extract_model_ids,
    models_endpoint, normalize_base_url, parse_model_output, translate_texts_with_config,
    user_prompt, validate_api_key, validate_request,
  };

  fn request() -> TranslateTextsRequest {
    TranslateTextsRequest {
      items: vec![TranslationItem {
        id: "s0".to_owned(),
        text: "Install Mod".to_owned(),
      }],
      target_language: "zh-CN".to_owned(),
      session_id: "dmm-session-1".to_owned(),
    }
  }

  #[test]
  fn validates_supported_batch() {
    assert!(validate_request(&request()).is_ok());
  }

  #[test]
  fn rejects_invalid_language_and_duplicate_ids() {
    let mut invalid_language = request();
    invalid_language.target_language = "fr-FR".to_owned();
    assert!(validate_request(&invalid_language).is_err());

    let mut duplicate = request();
    duplicate.items.push(duplicate.items[0].clone());
    assert!(validate_request(&duplicate).is_err());
  }

  #[test]
  fn encodes_user_prompt_as_a_mapping() {
    let prompt = user_prompt(&request().items).unwrap();
    assert!(prompt.contains(r#""s0":"Install Mod""#));
  }

  #[test]
  fn parses_json_output_and_falls_back_for_missing_ids() {
    let items = request().items;
    let parsed = parse_model_output(
      r#"```json
      {"s0":"安装模组"}
    ```"#,
      &items,
    )
    .unwrap();
    assert_eq!(parsed.get("s0").map(String::as_str), Some("安装模组"));

    let fallback = parse_model_output(r#"{}"#, &items).unwrap();
    assert_eq!(fallback.get("s0").map(String::as_str), Some("Install Mod"));
  }

  #[test]
  fn extracts_openai_and_anthropic_completions() {
    let openai = r#"{"choices":[{"finish_reason":"stop","message":{"content":"{}"}}]}"#;
    assert_eq!(
      completion_content(openai, ApiProtocol::OpenAi).unwrap(),
      "{}"
    );
    let parts =
      r#"{"choices":[{"message":{"content":[{"type":"text","text":"{\"s0\":\"安装\"}"}]}}]}"#;
    assert_eq!(
      completion_content(parts, ApiProtocol::OpenAi).unwrap(),
      r#"{"s0":"安装"}"#
    );
    let anthropic = r#"{"content":[{"type":"text","text":"{}"}]}"#;
    assert_eq!(
      completion_content(anthropic, ApiProtocol::Anthropic).unwrap(),
      "{}"
    );
  }

  #[test]
  fn builds_provider_endpoints_and_model_lists() {
    assert_eq!(
      chat_endpoint("https://api.example.com/v1", ApiProtocol::OpenAi).unwrap(),
      "https://api.example.com/v1/chat/completions"
    );
    assert_eq!(
      chat_endpoint(
        "https://api.example.com/v1/chat/completions",
        ApiProtocol::OpenAi
      )
      .unwrap(),
      "https://api.example.com/v1/chat/completions"
    );
    assert_eq!(
      chat_endpoint("https://api.anthropic.com/v1", ApiProtocol::Anthropic).unwrap(),
      "https://api.anthropic.com/v1/messages"
    );
    assert_eq!(
      models_endpoint("https://api.example.com/v1", ApiProtocol::OpenAi).unwrap(),
      "https://api.example.com/v1/models"
    );
    let models = extract_model_ids(&serde_json::json!({
      "data": [{"id": "model-b"}, {"id": "model-a"}, {"id": "model-b"}]
    }));
    assert_eq!(models, vec!["model-a", "model-b"]);
  }

  #[test]
  fn validates_user_supplied_api_settings_and_migrates_legacy_config() {
    assert_eq!(
      validate_api_key("  sk-example-key  ").unwrap(),
      "sk-example-key"
    );
    assert!(validate_api_key("").is_err());
    assert!(validate_api_key("bad key").is_err());
    assert!(normalize_base_url("http://example.com/v1").is_err());
    assert!(normalize_base_url("https://user:pass@example.com/v1").is_err());
    assert!(normalize_base_url("http://127.0.0.1:8080/v1").is_ok());
    let mut legacy = AiTranslationConfig {
      version: 0,
      active_provider_id: None,
      providers: Vec::new(),
      api_key: Some("sk-legacy".to_owned()),
      api_url: Some("https://api.example.com/v1/chat/completions".to_owned()),
    };
    super::migrate_config(&mut legacy);
    assert_eq!(legacy.version, 2);
    assert_eq!(legacy.providers.len(), 1);
    assert_eq!(
      legacy.providers[0].base_url,
      "https://api.example.com/v1/chat/completions"
    );
    assert!(legacy.api_key.is_none());
  }

  #[tokio::test]
  #[ignore = "requires a live OpenCode Go subscription and OPENCODE_API_KEY"]
  async fn translates_texts_live() {
    let mut live_request = request();
    live_request.items = vec![
      TranslationItem {
        id: "s0".to_owned(),
        text: "Install mod".to_owned(),
      },
      TranslationItem {
        id: "s1".to_owned(),
        text: "Open settings".to_owned(),
      },
    ];
    let api_key = std::env::var("OPENCODE_API_KEY")
      .expect("OPENCODE_API_KEY is required for the ignored live test");
    let config = RuntimeAiTranslationConfig {
      protocol: ApiProtocol::OpenAi,
      auth_mode: AuthMode::Bearer,
      api_key: Some(validate_api_key(&api_key).unwrap()),
      endpoint: "https://opencode.ai/inference/go/openai/v1/chat/completions".to_owned(),
      model: DEFAULT_MODEL.to_owned(),
    };
    let response = translate_texts_with_config(live_request, config)
      .await
      .unwrap();
    let first = response.translations.get("s0").unwrap();
    let second = response.translations.get("s1").unwrap();
    assert_ne!(first, "Install mod");
    assert_ne!(second, "Open settings");
    assert!(
      first
        .chars()
        .any(|character| ('\u{3400}'..='\u{9fff}').contains(&character))
    );
    assert!(
      second
        .chars()
        .any(|character| ('\u{3400}'..='\u{9fff}').contains(&character))
    );
  }
}
