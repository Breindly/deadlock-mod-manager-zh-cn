import type { AiProviderAuthMode, AiProviderProtocol } from "./types";

export interface AiProviderPreset {
  id: string;
  name: string;
  protocol: AiProviderProtocol;
  baseUrl: string;
  authMode: AiProviderAuthMode;
  defaultModels: string[];
  accessNote?: string;
}

// Only the in-app Chinese UI renders provider notes. Model IDs reflect the
// official catalogues at build time; "Fetch available models" remains the
// source of truth when providers add or retire models.
export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "opencode-go",
    name: "OpenCode Go",
    protocol: "openai",
    baseUrl: "https://opencode.ai/inference/go/openai/v1",
    authMode: "bearer",
    defaultModels: ["deepseek-v4.1-flash"],
    accessNote: "使用你的 OpenCode Go API 密钥与订阅额度。",
  },
  {
    id: "deepseek",
    name: "DeepSeek 官方",
    protocol: "openai",
    baseUrl: "https://api.deepseek.com",
    authMode: "bearer",
    defaultModels: ["deepseek-flash", "deepseek-v4-pro"],
    accessNote:
      "DeepSeek 官方 API；旧模型别名可能仍兼容，实际可用模型可点击“获取可用模型”确认。",
  },
  {
    id: "zhipu",
    name: "智谱 BigModel（含官方免费模型）",
    protocol: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    authMode: "bearer",
    defaultModels: [
      "glm-4.7-flash",
      "glm-4.5-flash",
      "glm-4-flash-250414",
      "glm-5.3-flash",
      "glm-5.4",
    ],
    accessNote:
      "可以接入免费模型：GLM-4.7-Flash、GLM-4.5-Flash、GLM-4-Flash-250414。仍需注册智谱开放平台并填写 API 密钥，免费模型可能有并发或频率限制。",
  },
  {
    id: "qwen",
    name: "通义千问（阿里云百炼）",
    protocol: "openai",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    authMode: "bearer",
    defaultModels: ["qwen3.8-flash", "qwen3.7-plus", "qwen-plus", "qwen-max"],
    accessNote:
      "阿里云百炼首次开通通常发放各模型新人免费额度，官方当前说明有效期约 90 天，额度用完后可能自动按量计费；建议在控制台开启“用完即停”。",
  },
  {
    id: "doubao",
    name: "豆包（火山方舟）",
    protocol: "openai",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    authMode: "bearer",
    defaultModels: [
      "doubao-seed-2-1-turbo",
      "doubao-seed-2-1-pro",
      "doubao-seed-2-0-code",
      "doubao-pro-256k",
    ],
    accessNote:
      "豆包网页版/App 免费使用不等于开放 API。这里接入火山方舟 API：需要 API Key，部分模型还可能要填推理接入点 ID（ep-…）；新用户活动可领取免费 Tokens，是否符合条件与额度以火山方舟控制台为准。",
  },
  {
    id: "moonshot",
    name: "Kimi（月之暗面）",
    protocol: "openai",
    baseUrl: "https://api.moonshot.cn/v1",
    authMode: "bearer",
    defaultModels: ["kimi-k3.1-pro", "kimi-k3", "kimi-k2.7-code"],
    accessNote:
      "Kimi 开放平台 API；请使用对应模型的 API Key，模型上下架与活动以官方平台为准。",
  },
  {
    id: "minimax",
    name: "MiniMax",
    protocol: "openai",
    baseUrl: "https://api.minimax.cn/v1",
    authMode: "bearer",
    defaultModels: [
      "MiniMax-M3.1-Flash",
      "MiniMax-M4-Highspeed",
      "MiniMax-M4",
      "MiniMax-M3",
    ],
    accessNote:
      "MiniMax 国内 OpenAI 兼容接口；也提供 Anthropic 兼容端点，本预设使用 /chat/completions。",
  },
  {
    id: "siliconflow",
    name: "硅基流动 SiliconFlow（含免费模型）",
    protocol: "openai",
    baseUrl: "https://api.siliconflow.cn/v1",
    authMode: "bearer",
    defaultModels: [
      "THUDM/GLM-Z1-9B-0414",
      "deepseek-ai/DeepSeek-V4.1-Flash",
      "Qwen/Qwen3.8-27B",
      "zai-org/GLM-5.3-Flash",
    ],
    accessNote:
      "官方价格页当前列有免费文本模型（如 THUDM/GLM-Z1-9B-0414）；其他模型可能收费，免费模型和限流会调整，请以价格页与“获取可用模型”结果为准。",
  },
  {
    id: "openrouter",
    name: "OpenRouter（含 :free 免费模型）",
    protocol: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    authMode: "bearer",
    defaultModels: [
      "z-ai/glm-5.3:free",
      "google/gemma-4-31b-it:free",
      "nvidia/nemotron-3.5-lightning:free",
    ],
    accessNote:
      "OpenRouter 当前目录含 :free 免费模型（包括智谱 GLM 等），需要 OpenRouter API Key 并遵守限流与账号隐私设置；免费列表和可用性以实时模型接口为准。",
  },
  {
    id: "openai",
    name: "OpenAI",
    protocol: "openai",
    baseUrl: "https://api.openai.com/v1",
    authMode: "bearer",
    defaultModels: ["gpt-4o-mini", "gpt-4.1-mini"],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    authMode: "x-api-key",
    defaultModels: ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"],
  },
  {
    id: "gemini",
    name: "Google Gemini（OpenAI 兼容）",
    protocol: "openai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    authMode: "bearer",
    defaultModels: ["gemini-2.5-flash", "gemini-2.5-pro"],
  },
  {
    id: "groq",
    name: "Groq",
    protocol: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    authMode: "bearer",
    defaultModels: [],
  },
  {
    id: "ollama",
    name: "Ollama（本机免费运行）",
    protocol: "openai",
    baseUrl: "http://127.0.0.1:11434/v1",
    authMode: "none",
    defaultModels: [],
    accessNote:
      "完全在本机运行，不需要 API 密钥；先安装 Ollama 并下载模型，然后点击“获取可用模型”。会占用本机显存或内存。",
  },
  {
    id: "custom-openai",
    name: "自定义 OpenAI 兼容 API",
    protocol: "openai",
    baseUrl: "",
    authMode: "bearer",
    defaultModels: [],
    accessNote:
      "适用于兼容 /chat/completions 的任意服务，也支持只填完整接口地址。密钥只保留在本机。",
  },
  {
    id: "custom-anthropic",
    name: "自定义 Anthropic 兼容 API",
    protocol: "anthropic",
    baseUrl: "",
    authMode: "x-api-key",
    defaultModels: [],
    accessNote:
      "适用于兼容 /messages 的 Anthropic 协议服务。默认使用 x-api-key 与 anthropic-version 请求头。",
  },
];
