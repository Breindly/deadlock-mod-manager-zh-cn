using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Deadlock Mod Manager 一键汉化工具")]
[assembly: AssemblyDescription("为 Deadlock Mod Manager 2.3.0 一键安装完整简体中文与可选 AI 实时翻译")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace DeadlockZhTool
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }

    internal sealed class MainForm : Form
    {
        private const string OriginalHash =
            "50E36DDC356C20AFC4770F92EAB975C4BD07BFFF0FB486BBC050513F9ACD0BD4";
        private const string ConfigFolder = "dev.stormix.deadlock-mod-manager";
        private const string ConfigFileName = "ai-translation.json";
        private const string AppProcessName = "deadlock-mod-manager";
        private const string LocalizedResource = "DeadlockModManager.Localized.exe.gz";
        private const string OriginalResource = "DeadlockModManager.Original.exe.gz";

        private static readonly string[] KnownLegacyLocalizedHashes =
        {
            "1557B106791664FD3ACAF05FB2CB626648B9C5400F0E164B69D38B296BFE85D9",
            "D0515191B11B1750D16024E690DE5D828CD462400326E40BCAA47030F0F1DA3B",
            "CFBB2A35341EDB2CC6754A34A9AA59E3814E90A21CED9BDE682992E9A87D21EA"
        };

        private sealed class ToolProviderPreset
        {
            public string Id;
            public string Name;
            public string Protocol;
            public string AuthMode;
            public string BaseUrl;
            public string DefaultModel;
            public string[] SuggestedModels;
            public string AccessNote;

            public override string ToString()
            {
                return Name;
            }
        }

        private static readonly ToolProviderPreset[] ProviderPresets =
        {
            new ToolProviderPreset
            {
                Id = "opencode-go",
                Name = "OpenCode Go",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://opencode.ai/inference/go/openai/v1",
                DefaultModel = "deepseek-v4.1-flash",
                SuggestedModels = new[] { "deepseek-v4.1-flash" }
            },
            new ToolProviderPreset
            {
                Id = "deepseek",
                Name = "DeepSeek 官方",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://api.deepseek.com",
                DefaultModel = "deepseek-flash",
                SuggestedModels = new[] { "deepseek-flash", "deepseek-v4-pro" },
                AccessNote = "DeepSeek 官方 API；可用模型以“获取可用模型”为准"
            },
            new ToolProviderPreset
            {
                Id = "zhipu",
                Name = "智谱 BigModel（含官方免费模型）",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://open.bigmodel.cn/api/paas/v4",
                DefaultModel = "glm-4.7-flash",
                SuggestedModels = new[] { "glm-4.7-flash", "glm-4.5-flash", "glm-4-flash-250414", "glm-5.3-flash", "glm-5.4" },
                AccessNote = "可接入官方免费模型：GLM-4.7-Flash / GLM-4.5-Flash / GLM-4-Flash-250414（需 API Key，有限流）"
            },
            new ToolProviderPreset
            {
                Id = "qwen",
                Name = "通义千问（阿里云百炼）",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://dashscope.aliyuncs.com/compatible-mode/v1",
                DefaultModel = "qwen3.8-flash",
                SuggestedModels = new[] { "qwen3.8-flash", "qwen3.7-plus", "qwen-plus", "qwen-max" },
                AccessNote = "阿里云百炼新人通常有免费额度，当前官方说明约 90 天；建议开启“用完即停”"
            },
            new ToolProviderPreset
            {
                Id = "doubao",
                Name = "豆包（火山方舟）",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://ark.cn-beijing.volces.com/api/v3",
                DefaultModel = "doubao-seed-2-1-turbo",
                SuggestedModels = new[] { "doubao-seed-2-1-turbo", "doubao-seed-2-1-pro", "doubao-seed-2-0-code", "doubao-pro-256k" },
                AccessNote = "豆包 App 免费不等于 API 免费；需方舟 API Key/接入点，新用户免费 Tokens 以官方活动为准"
            },
            new ToolProviderPreset
            {
                Id = "minimax",
                Name = "MiniMax",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://api.minimax.cn/v1",
                DefaultModel = "MiniMax-M3.1-Flash",
                SuggestedModels = new[] { "MiniMax-M3.1-Flash", "MiniMax-M4-Highspeed", "MiniMax-M4", "MiniMax-M3" },
                AccessNote = "MiniMax 国内 OpenAI 兼容接口"
            },
            new ToolProviderPreset
            {
                Id = "openai",
                Name = "OpenAI",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://api.openai.com/v1",
                DefaultModel = "gpt-4o-mini",
                SuggestedModels = new[] { "gpt-4o-mini", "gpt-4.1-mini" }
            },
            new ToolProviderPreset
            {
                Id = "anthropic",
                Name = "Anthropic",
                Protocol = "anthropic",
                AuthMode = "x-api-key",
                BaseUrl = "https://api.anthropic.com/v1",
                DefaultModel = "claude-sonnet-4-20250514",
                SuggestedModels = new[] { "claude-sonnet-4-20250514", "claude-3-5-haiku-latest" }
            },
            new ToolProviderPreset
            {
                Id = "gemini",
                Name = "Google Gemini（OpenAI 兼容）",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://generativelanguage.googleapis.com/v1beta/openai",
                DefaultModel = "gemini-2.5-flash",
                SuggestedModels = new[] { "gemini-2.5-flash", "gemini-2.5-pro" }
            },
            new ToolProviderPreset
            {
                Id = "openrouter",
                Name = "OpenRouter（含 :free 免费模型）",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://openrouter.ai/api/v1",
                DefaultModel = "z-ai/glm-5.3:free",
                SuggestedModels = new[] { "z-ai/glm-5.3:free", "google/gemma-4-31b-it:free", "nvidia/nemotron-3.5-lightning:free" },
                AccessNote = "含 :free 免费模型（含智谱 GLM），需 API Key 并受频率限制；列表以实时接口为准"
            },
            new ToolProviderPreset
            {
                Id = "siliconflow",
                Name = "硅基流动 SiliconFlow（含免费模型）",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://api.siliconflow.cn/v1",
                DefaultModel = "THUDM/GLM-Z1-9B-0414",
                SuggestedModels = new[] { "THUDM/GLM-Z1-9B-0414", "deepseek-ai/DeepSeek-V4.1-Flash", "Qwen/Qwen3.8-27B", "zai-org/GLM-5.3-Flash" },
                AccessNote = "官方价格页列有免费文本模型 THUDM/GLM-Z1-9B-0414；其他模型可能收费，以官网为准"
            },
            new ToolProviderPreset
            {
                Id = "moonshot",
                Name = "Kimi（月之暗面）",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://api.moonshot.cn/v1",
                DefaultModel = "kimi-k3.1-pro",
                SuggestedModels = new[] { "kimi-k3.1-pro", "kimi-k3", "kimi-k2.7-code" },
                AccessNote = "Kimi 开放平台 API；模型上下架与优惠以官方平台为准"
            },
            new ToolProviderPreset
            {
                Id = "groq",
                Name = "Groq",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "https://api.groq.com/openai/v1",
                DefaultModel = "",
                SuggestedModels = new string[0]
            },
            new ToolProviderPreset
            {
                Id = "ollama",
                Name = "Ollama（本机免费，无需 API 密钥）",
                Protocol = "openai",
                AuthMode = "none",
                BaseUrl = "http://127.0.0.1:11434/v1",
                DefaultModel = "",
                SuggestedModels = new string[0],
                AccessNote = "完全在本机运行，无需 API 密钥；请先安装 Ollama 并下载对应模型（填写本机实际已有模型 ID）"
            },
            new ToolProviderPreset
            {
                Id = "tool-custom-openai",
                Name = "自定义 OpenAI 兼容 API",
                Protocol = "openai",
                AuthMode = "bearer",
                BaseUrl = "",
                DefaultModel = "",
                SuggestedModels = new string[0]
            },
            new ToolProviderPreset
            {
                Id = "tool-custom-anthropic",
                Name = "自定义 Anthropic 兼容 API",
                Protocol = "anthropic",
                AuthMode = "x-api-key",
                BaseUrl = "",
                DefaultModel = "",
                SuggestedModels = new string[0]
            }
        };

        private readonly Color accent = Color.FromArgb(71, 103, 238);
        private readonly Color ink = Color.FromArgb(28, 37, 58);
        private readonly Color muted = Color.FromArgb(101, 113, 135);
        private readonly TextBox pathBox = new TextBox();
        private readonly ComboBox providerBox = new ComboBox();
        private readonly TextBox apiKeyBox = new TextBox();
        private readonly TextBox apiUrlBox = new TextBox();
        private readonly ComboBox modelBox = new ComboBox();
        private readonly CheckBox showKeyBox = new CheckBox();
        private readonly CheckBox launchBox = new CheckBox();
        private readonly Button installButton = new Button();
        private readonly Button restoreButton = new Button();
        private readonly Button pickButton = new Button();
        private readonly Label statusLabel = new Label();
        private readonly Label providerInfoLabel = new Label();
        private readonly TextBox logBox = new TextBox();
        private bool busy;

        public MainForm()
        {
            Text = "Deadlock Mod Manager 一键汉化工具";
            ClientSize = new Size(820, 838);
            MinimumSize = MaximumSize = new Size(838, 877);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(245, 247, 251);
            Font = new Font("Microsoft YaHei UI", 9.5F, FontStyle.Regular);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            AutoScaleMode = AutoScaleMode.Dpi;
            AutoScaleDimensions = new SizeF(96F, 96F);
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);

            BuildUi();
            string detected = DetectInstallPath();
            if (!String.IsNullOrEmpty(detected))
            {
                pathBox.Text = detected;
                AppendLog("已自动检测到安装位置：" + detected);
            }
            else
            {
                AppendLog("未自动找到 Deadlock Mod Manager，请点击“选择”定位 deadlock-mod-manager.exe。");
            }
        }

        private void BuildUi()
        {
            var header = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(820, 102),
                BackColor = Color.FromArgb(24, 33, 56)
            };
            Controls.Add(header);

            var accentBar = new Panel
            {
                Location = new Point(0, 98),
                Size = new Size(820, 4),
                BackColor = accent
            };
            Controls.Add(accentBar);

            header.Controls.Add(new Label
            {
                Text = "Deadlock Mod Manager 一键汉化工具",
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei UI", 18F, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(28, 16)
            });
            header.Controls.Add(new Label
            {
                Text = "完整简体中文界面  ·  可选 AI 实时翻译  ·  适用于官方 2.3.0",
                ForeColor = Color.FromArgb(189, 201, 228),
                Font = new Font("Microsoft YaHei UI", 9.5F),
                AutoSize = true,
                Location = new Point(31, 62)
            });

            Controls.Add(MakeSectionLabel("1. 安装位置", 28, 122));

            pathBox.Location = new Point(28, 151);
            pathBox.Size = new Size(652, 30);
            pathBox.ReadOnly = true;
            pathBox.BackColor = Color.White;
            pathBox.ForeColor = ink;
            pathBox.BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(pathBox);

            pickButton.Text = "选择…";
            pickButton.Location = new Point(692, 149);
            pickButton.Size = new Size(100, 32);
            StyleSecondaryButton(pickButton);
            pickButton.Click += delegate { PickInstallFile(); };
            Controls.Add(pickButton);

            var apiCard = new Panel
            {
                Location = new Point(24, 198),
                Size = new Size(772, 390),
                BackColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(apiCard);

            apiCard.Controls.Add(new Label
            {
                Text = "2. API 设置（可选）",
                Font = new Font("Microsoft YaHei UI", 11.5F, FontStyle.Bold),
                ForeColor = ink,
                AutoSize = true,
                Location = new Point(18, 14)
            });
            apiCard.Controls.Add(new Label
            {
                Text = "云端免费模型也需平台 API 密钥；密钥留空时仅静态中文，本机 Ollama 可免密钥。",
                ForeColor = muted,
                AutoSize = true,
                Location = new Point(18, 48)
            });

            apiCard.Controls.Add(new Label
            {
                Text = "模型提供商",
                ForeColor = ink,
                AutoSize = true,
                Location = new Point(18, 88)
            });
            providerBox.Location = new Point(112, 83);
            providerBox.Size = new Size(636, 30);
            providerBox.DropDownStyle = ComboBoxStyle.DropDownList;
            providerBox.Font = new Font("Microsoft YaHei UI", 9.5F);
            foreach (ToolProviderPreset preset in ProviderPresets)
            {
                providerBox.Items.Add(preset);
            }
            providerBox.DisplayMember = "Name";
            providerBox.SelectedIndex = 0;
            providerBox.SelectedIndexChanged += delegate
            {
                var selected = providerBox.SelectedItem as ToolProviderPreset;
                if (selected != null) ApplyProviderPreset(selected);
            };
            apiCard.Controls.Add(providerBox);
            ApplyProviderPreset(ProviderPresets[0]);

            apiCard.Controls.Add(new Label
            {
                Text = "API 密钥",
                ForeColor = ink,
                AutoSize = true,
                Location = new Point(18, 138)
            });
            apiKeyBox.Location = new Point(112, 133);
            apiKeyBox.Size = new Size(520, 30);
            apiKeyBox.UseSystemPasswordChar = true;
            apiKeyBox.BorderStyle = BorderStyle.FixedSingle;
            apiKeyBox.Font = new Font("Consolas", 10F);
            apiKeyBox.TextChanged += delegate { };
            apiCard.Controls.Add(apiKeyBox);

            showKeyBox.Text = "显示密钥";
            showKeyBox.ForeColor = muted;
            showKeyBox.AutoSize = true;
            showKeyBox.Location = new Point(646, 137);
            showKeyBox.CheckedChanged += delegate
            {
                apiKeyBox.UseSystemPasswordChar = !showKeyBox.Checked;
            };
            apiCard.Controls.Add(showKeyBox);

            apiCard.Controls.Add(new Label
            {
                Text = "API 地址",
                ForeColor = ink,
                AutoSize = true,
                Location = new Point(18, 188)
            });
            apiUrlBox.Location = new Point(112, 183);
            apiUrlBox.Size = new Size(636, 30);
            apiUrlBox.BorderStyle = BorderStyle.FixedSingle;
            apiUrlBox.Font = new Font("Consolas", 9F);
            apiCard.Controls.Add(apiUrlBox);

            apiCard.Controls.Add(new Label
            {
                Text = "可填写 API 基础地址或完整接口地址；OpenAI 兼容与 Anthropic 原生协议会自动拼接路径。",
                ForeColor = muted,
                Font = new Font("Microsoft YaHei UI", 8.5F),
                AutoSize = true,
                Location = new Point(112, 214)
            });

            apiCard.Controls.Add(new Label
            {
                Text = "模型",
                ForeColor = ink,
                AutoSize = true,
                Location = new Point(18, 254)
            });
            modelBox.Location = new Point(112, 249);
            modelBox.Size = new Size(636, 30);
            modelBox.DropDownStyle = ComboBoxStyle.DropDown;
            modelBox.Font = new Font("Consolas", 9.5F);
            apiCard.Controls.Add(modelBox);
            providerInfoLabel.ForeColor = Color.FromArgb(55, 103, 180);
            providerInfoLabel.Font = new Font("Microsoft YaHei UI", 8F);
            providerInfoLabel.AutoSize = false;
            providerInfoLabel.AutoEllipsis = true;
            providerInfoLabel.Location = new Point(112, 279);
            providerInfoLabel.Size = new Size(636, 20);
            providerInfoLabel.Text = "";
            apiCard.Controls.Add(providerInfoLabel);

            var privacyPanel = new Panel
            {
                Location = new Point(18, 306),
                Size = new Size(732, 64),
                BackColor = Color.FromArgb(242, 245, 253)
            };
            apiCard.Controls.Add(privacyPanel);
            privacyPanel.Controls.Add(new Label
            {
                Text = "提供商、模型和密钥只保存在当前 Windows 用户的本地配置中，不会写入安装包、程序或日志。\r\n再次运行本工具时，需认证的提供商留空密钥会关闭实时翻译；本机 Ollama 可免密钥。",
                ForeColor = Color.FromArgb(65, 82, 121),
                Font = new Font("Microsoft YaHei UI", 8.8F),
                AutoSize = false,
                Size = new Size(706, 52),
                Location = new Point(12, 8)
            });

            launchBox.Text = "安装完成后启动 Deadlock Mod Manager";
            launchBox.Checked = true;
            launchBox.AutoSize = true;
            launchBox.ForeColor = ink;
            launchBox.Location = new Point(32, 602);
            Controls.Add(launchBox);

            installButton.Text = "一键汉化";
            installButton.Location = new Point(28, 640);
            installButton.Size = new Size(190, 46);
            installButton.BackColor = accent;
            installButton.ForeColor = Color.White;
            installButton.FlatStyle = FlatStyle.Flat;
            installButton.FlatAppearance.BorderSize = 0;
            installButton.Font = new Font("Microsoft YaHei UI", 11F, FontStyle.Bold);
            installButton.Cursor = Cursors.Hand;
            installButton.Click += delegate { InstallLocalization(); };
            Controls.Add(installButton);

            restoreButton.Text = "恢复官方原版";
            restoreButton.Location = new Point(230, 640);
            restoreButton.Size = new Size(154, 46);
            StyleSecondaryButton(restoreButton);
            restoreButton.Click += delegate { RestoreOriginal(); };
            Controls.Add(restoreButton);

            var exitButton = new Button
            {
                Text = "退出",
                Location = new Point(708, 640),
                Size = new Size(84, 46)
            };
            StyleSecondaryButton(exitButton);
            exitButton.Click += delegate { Close(); };
            Controls.Add(exitButton);

            statusLabel.Text = "准备就绪";
            statusLabel.ForeColor = accent;
            statusLabel.Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Bold);
            statusLabel.AutoSize = true;
            statusLabel.Location = new Point(30, 702);
            Controls.Add(statusLabel);

            logBox.Location = new Point(28, 730);
            logBox.Size = new Size(764, 96);
            logBox.Multiline = true;
            logBox.ReadOnly = true;
            logBox.ScrollBars = ScrollBars.Vertical;
            logBox.BackColor = Color.White;
            logBox.ForeColor = Color.FromArgb(57, 67, 88);
            logBox.BorderStyle = BorderStyle.FixedSingle;
            logBox.Font = new Font("Microsoft YaHei UI", 8.5F);
            Controls.Add(logBox);
        }

        private void ApplyProviderPreset(ToolProviderPreset preset)
        {
            apiUrlBox.Text = preset.BaseUrl;
            modelBox.Items.Clear();
            foreach (string model in preset.SuggestedModels)
            {
                modelBox.Items.Add(model);
            }
            modelBox.Text = preset.DefaultModel;
            providerInfoLabel.Text = preset.AccessNote ?? "";
        }

        private static Label MakeSectionLabel(string text, int x, int y)
        {
            return new Label
            {
                Text = text,
                Font = new Font("Microsoft YaHei UI", 10.5F, FontStyle.Bold),
                ForeColor = Color.FromArgb(28, 37, 58),
                AutoSize = true,
                Location = new Point(x, y)
            };
        }

        private void StyleSecondaryButton(Button button)
        {
            button.BackColor = Color.White;
            button.ForeColor = ink;
            button.FlatStyle = FlatStyle.Flat;
            button.FlatAppearance.BorderColor = Color.FromArgb(204, 212, 229);
            button.FlatAppearance.BorderSize = 1;
            button.Cursor = Cursors.Hand;
        }

        private void PickInstallFile()
        {
            if (busy) return;
            using (var dialog = new OpenFileDialog())
            {
                dialog.Title = "选择 Deadlock Mod Manager 主程序";
                dialog.Filter = "Deadlock Mod Manager (deadlock-mod-manager.exe)|deadlock-mod-manager.exe|可执行文件 (*.exe)|*.exe";
                dialog.CheckFileExists = true;
                string current = pathBox.Text.Trim();
                if (current.Length > 0 && File.Exists(current))
                {
                    dialog.InitialDirectory = Path.GetDirectoryName(current);
                    dialog.FileName = Path.GetFileName(current);
                }
                if (dialog.ShowDialog(this) == DialogResult.OK)
                {
                    pathBox.Text = Path.GetFullPath(dialog.FileName);
                    AppendLog("已选择安装位置：" + pathBox.Text);
                }
            }
        }

        private void SetBusy(bool value)
        {
            busy = value;
            installButton.Enabled = !value;
            restoreButton.Enabled = !value;
            pickButton.Enabled = !value;
            apiKeyBox.Enabled = !value;
            apiUrlBox.Enabled = !value;
            providerBox.Enabled = !value;
            modelBox.Enabled = !value;
            showKeyBox.Enabled = !value;
            launchBox.Enabled = !value;
            Cursor = value ? Cursors.WaitCursor : Cursors.Default;
        }

        private void InstallLocalization()
        {
            if (busy) return;
            string target = pathBox.Text.Trim();
            string apiKey = apiKeyBox.Text.Trim();
            string apiUrl = apiUrlBox.Text.Trim();
            string selectedModel = modelBox.Text.Trim();
            var provider = providerBox.SelectedItem as ToolProviderPreset ?? ProviderPresets[0];
            bool keylessLocalProvider = String.Equals(
                provider.AuthMode, "none", StringComparison.OrdinalIgnoreCase);
            try
            {
                target = ValidateTargetPath(target);
                if (apiKey.Length > 0 || keylessLocalProvider)
                {
                    if (apiKey.Length > 0) ValidateApiKey(apiKey);
                    apiUrl = ValidateApiUrl(apiUrl);
                    selectedModel = ValidateModelId(selectedModel);
                }
            }
            catch (Exception ex)
            {
                statusLabel.Text = "输入有误";
                statusLabel.ForeColor = Color.FromArgb(201, 56, 56);
                MessageBox.Show(this, ex.Message, "无法开始", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            SetBusy(true);
            string tempDir = Path.Combine(Path.GetTempPath(), "DMMChineseTool-" + Guid.NewGuid().ToString("N"));
            try
            {
                Directory.CreateDirectory(tempDir);
                statusLabel.Text = "正在准备汉化文件…";
                statusLabel.ForeColor = accent;
                AppendLog("开始校验安装目标…");

                string originalTemp = Path.Combine(tempDir, "original.exe");
                string localizedTemp = Path.Combine(tempDir, "localized.exe");
                ExtractResource(OriginalResource, originalTemp);
                if (!String.Equals(HashFile(originalTemp), OriginalHash, StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException("工具内置的原版文件完整性校验失败，请重新获取工具。");
                }

                ExtractResource(LocalizedResource, localizedTemp);
                string localizedHash = HashFile(localizedTemp);
                string targetHash = HashFile(target);
                if (!String.Equals(targetHash, OriginalHash, StringComparison.OrdinalIgnoreCase) &&
                    !String.Equals(targetHash, localizedHash, StringComparison.OrdinalIgnoreCase) &&
                    !IsKnownLegacyLocalized(targetHash))
                {
                    throw new InvalidOperationException(
                        "此安装不是官方 Deadlock Mod Manager 2.3.0 或已知的增强版，已停止以免覆盖其他版本。\r\n" +
                        "请先安装/恢复官方 2.3.0 后再运行本工具。");
                }

                AppendLog("安装目标校验通过。");
                StopManagerProcesses();

                string backupDirectory = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "DeadlockModManagerChineseTool", "backup");
                Directory.CreateDirectory(backupDirectory);
                string backupPath = Path.Combine(backupDirectory, "deadlock-mod-manager-original-2.3.0.exe");
                if (!File.Exists(backupPath) ||
                    !String.Equals(HashFile(backupPath), OriginalHash, StringComparison.OrdinalIgnoreCase))
                {
                    File.Copy(originalTemp, backupPath, true);
                    AppendLog("已保存官方 2.3.0 原版备份。");
                }

                statusLabel.Text = "正在安装完整简体中文版…";
                AppendLog("正在写入汉化版主程序…");
                File.Copy(localizedTemp, target, true);
                if (!String.Equals(HashFile(target), localizedHash, StringComparison.OrdinalIgnoreCase))
                {
                    File.Copy(backupPath, target, true);
                    throw new InvalidOperationException("写入后的完整性校验失败，已自动恢复原版。");
                }

                ApplyApiConfiguration(apiKey, apiUrl, provider, selectedModel);
                AppendLog("安装完成。文件 SHA-256：" + localizedHash);
                AppendLog("原版备份位置：" + backupPath);

                bool aiEnabled = apiKey.Length > 0 || keylessLocalProvider;
                statusLabel.Text = aiEnabled
                    ? "安装完成 · AI 实时翻译已启用"
                    : "安装完成 · 仅静态简体中文";
                statusLabel.ForeColor = Color.FromArgb(24, 148, 95);
                apiKeyBox.Clear();
                string summary = aiEnabled
                    ? "完整简体中文和 AI 实时翻译已安装。\r\n已选择：" + provider.Name + " · " + selectedModel + "\r\nAPI 密钥已保存到当前用户的本地配置。"
                    : "完整静态简体中文已安装。\r\n未填写 API 密钥，因此实时翻译保持关闭；以后可随时在软件设置或本工具中配置。";
                if (aiEnabled && keylessLocalProvider)
                {
                    summary = "完整简体中文和本机 AI 实时翻译已安装。\r\n已选择：" + provider.Name + " · " + selectedModel +
                        "\r\n本机免认证接口不需要 API 密钥。";
                }
                MessageBox.Show(this, summary, "一键汉化完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
                if (launchBox.Checked)
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = target,
                        UseShellExecute = true
                    });
                    AppendLog("已启动 Deadlock Mod Manager。");
                }
            }
            catch (UnauthorizedAccessException)
            {
                FailInstall("没有权限写入安装目录。请关闭程序后，右键本工具选择“以管理员身份运行”再试。");
            }
            catch (Exception ex)
            {
                FailInstall(ex.Message);
            }
            finally
            {
                try
                {
                    if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
                }
                catch
                {
                }
                SetBusy(false);
            }
        }

        private void RestoreOriginal()
        {
            if (busy) return;
            string target;
            try
            {
                target = ValidateTargetPath(pathBox.Text.Trim());
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, ex.Message, "无法恢复", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            if (MessageBox.Show(
                    this,
                    "将关闭 Deadlock Mod Manager，恢复官方 2.3.0 主程序，并清除本机保存的 API 密钥。\r\n是否继续？",
                    "恢复官方原版",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question) != DialogResult.Yes)
            {
                return;
            }

            SetBusy(true);
            string tempDir = Path.Combine(Path.GetTempPath(), "DMMRestore-" + Guid.NewGuid().ToString("N"));
            try
            {
                Directory.CreateDirectory(tempDir);
                string originalTemp = Path.Combine(tempDir, "original.exe");
                ExtractResource(OriginalResource, originalTemp);
                if (!String.Equals(HashFile(originalTemp), OriginalHash, StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException("工具内置的原版文件完整性校验失败。");
                }

                StopManagerProcesses();
                File.Copy(originalTemp, target, true);
                if (!String.Equals(HashFile(target), OriginalHash, StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException("恢复后的文件校验失败。");
                }

                DeleteApiConfiguration();
                AppendLog("已恢复官方 2.3.0 原版，并清除 AI 配置。");
                statusLabel.Text = "已恢复官方原版";
                statusLabel.ForeColor = Color.FromArgb(24, 148, 95);
                MessageBox.Show(this, "官方 Deadlock Mod Manager 2.3.0 已恢复。", "恢复完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (UnauthorizedAccessException)
            {
                statusLabel.Text = "恢复失败：权限不足";
                statusLabel.ForeColor = Color.FromArgb(201, 56, 56);
                AppendLog("恢复失败：没有权限写入安装目录。");
                MessageBox.Show(this, "没有权限写入安装目录，请以管理员身份运行本工具。", "恢复失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            catch (Exception ex)
            {
                statusLabel.Text = "恢复失败";
                statusLabel.ForeColor = Color.FromArgb(201, 56, 56);
                AppendLog("恢复失败：" + ex.Message);
                MessageBox.Show(this, "恢复失败：" + ex.Message, "恢复失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                try
                {
                    if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
                }
                catch
                {
                }
                SetBusy(false);
            }
        }

        private void FailInstall(string message)
        {
            statusLabel.Text = "安装失败";
            statusLabel.ForeColor = Color.FromArgb(201, 56, 56);
            AppendLog("安装失败：" + message);
            MessageBox.Show(this, "安装失败：" + message, "一键汉化", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }

        private void ApplyApiConfiguration(
            string apiKey,
            string apiUrl,
            ToolProviderPreset provider,
            string selectedModel)
        {
            string path = ConfigPath();
            bool keylessLocalProvider = String.Equals(
                provider.AuthMode, "none", StringComparison.OrdinalIgnoreCase);
            if (apiKey.Length == 0 && !keylessLocalProvider)
            {
                if (File.Exists(path)) File.Delete(path);
                AppendLog("未填写 API 密钥：实时翻译关闭，仅使用静态简体中文。");
                return;
            }

            string directory = Path.GetDirectoryName(path);
            if (!Directory.Exists(directory)) Directory.CreateDirectory(directory);
            string json =
                "{\r\n" +
                "  \"version\": 2,\r\n" +
                "  \"activeProviderId\": \"" + JsonEscape(provider.Id) + "\",\r\n" +
                "  \"providers\": [\r\n" +
                "    {\r\n" +
                "      \"id\": \"" + JsonEscape(provider.Id) + "\",\r\n" +
                "      \"name\": \"" + JsonEscape(provider.Name) + "\",\r\n" +
                "      \"protocol\": \"" + JsonEscape(provider.Protocol) + "\",\r\n" +
                "      \"baseUrl\": \"" + JsonEscape(apiUrl) + "\",\r\n" +
                "      \"apiKey\": \"" + JsonEscape(apiKey) + "\",\r\n" +
                "      \"authMode\": \"" + JsonEscape(provider.AuthMode) + "\",\r\n" +
                "      \"models\": [\"" + JsonEscape(selectedModel) + "\"],\r\n" +
                "      \"selectedModel\": \"" + JsonEscape(selectedModel) + "\"\r\n" +
                "    }\r\n" +
                "  ]\r\n" +
                "}\r\n";
            File.WriteAllText(path, json, new UTF8Encoding(false));
            if (keylessLocalProvider)
            {
                AppendLog(
                    "已保存本机免认证提供商配置：" + provider.Name +
                    "，模型 " + selectedModel +
                    "，接口 " + new Uri(apiUrl).Host + "。");
            }
            else
            {
                AppendLog(
                    "已保存模型提供商配置：" + provider.Name +
                    "，模型 " + selectedModel +
                    "，接口 " + new Uri(apiUrl).Host + "。");
            }
        }

        private static void DeleteApiConfiguration()
        {
            string path = ConfigPath();
            if (File.Exists(path)) File.Delete(path);
        }

        private static string ConfigPath()
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                ConfigFolder,
                ConfigFileName);
        }

        private static void ValidateApiKey(string key)
        {
            if (key.Length > 512) throw new InvalidOperationException("API 密钥过长（最多 512 个字符）。");
            foreach (char c in key)
            {
                if (c < 33 || c > 126) throw new InvalidOperationException("API 密钥只能包含不含空格的 ASCII 可见字符。");
            }
        }

        private static string ValidateApiUrl(string raw)
        {
            string value = raw == null ? "" : raw.Trim();
            if (value.Length == 0) throw new InvalidOperationException("请填写 API 地址，或选择内置模型提供商。");
            if (value.Length > 2048) throw new InvalidOperationException("API 地址过长。");
            Uri uri;
            if (!Uri.TryCreate(value, UriKind.Absolute, out uri))
            {
                throw new InvalidOperationException("API 地址格式无效。");
            }
            bool localHttp = uri.Scheme == Uri.UriSchemeHttp &&
                (uri.IsLoopback || String.Equals(uri.Host, "localhost", StringComparison.OrdinalIgnoreCase));
            if (uri.Scheme != Uri.UriSchemeHttps && !localHttp)
            {
                throw new InvalidOperationException("API 地址必须使用 HTTPS（仅本机回环地址允许 HTTP）。");
            }
            if (!String.IsNullOrEmpty(uri.UserInfo))
            {
                throw new InvalidOperationException("API 地址中不能包含用户名或密码。");
            }
            if (!String.IsNullOrEmpty(uri.Fragment))
            {
                throw new InvalidOperationException("API 地址不能包含 # 片段。");
            }
            return value;
        }

        private static string ValidateModelId(string raw)
        {
            string value = raw == null ? "" : raw.Trim();
            if (value.Length == 0)
            {
                throw new InvalidOperationException("请选择或输入模型 ID。");
            }
            if (value.Length > 240)
            {
                throw new InvalidOperationException("模型 ID 过长。");
            }
            foreach (char c in value)
            {
                if (Char.IsControl(c)) throw new InvalidOperationException("模型 ID 中包含无效的控制字符。");
            }
            return value;
        }

        private static string ValidateTargetPath(string path)
        {
            if (String.IsNullOrWhiteSpace(path))
            {
                throw new InvalidOperationException("请先选择 Deadlock Mod Manager 的安装位置。");
            }
            string full;
            try
            {
                full = Path.GetFullPath(path);
            }
            catch
            {
                throw new InvalidOperationException("安装位置路径无效。");
            }
            if (!File.Exists(full))
            {
                throw new InvalidOperationException("找不到所选文件，请重新选择 deadlock-mod-manager.exe。");
            }
            if (!String.Equals(Path.GetFileName(full), "deadlock-mod-manager.exe", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("请选择 deadlock-mod-manager.exe。");
            }
            return full;
        }

        private static void StopManagerProcesses()
        {
            foreach (Process process in Process.GetProcessesByName(AppProcessName))
            {
                try
                {
                    if (!process.HasExited)
                    {
                        process.Kill();
                        process.WaitForExit(5000);
                    }
                }
                catch
                {
                }
                finally
                {
                    process.Dispose();
                }
            }
            System.Threading.Thread.Sleep(500);
        }

        private static void ExtractResource(string resourceName, string destination)
        {
            using (Stream compressed = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName))
            {
                if (compressed == null) throw new InvalidOperationException("工具资源缺失：" + resourceName);
                using (var gzip = new GZipStream(compressed, CompressionMode.Decompress))
                using (var output = new FileStream(destination, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    gzip.CopyTo(output);
                }
            }
        }

        private static string HashFile(string path)
        {
            using (var sha = SHA256.Create())
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            {
                return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", String.Empty);
            }
        }

        private static bool IsKnownLegacyLocalized(string hash)
        {
            foreach (string known in KnownLegacyLocalizedHashes)
            {
                if (String.Equals(hash, known, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static string JsonEscape(string value)
        {
            var builder = new StringBuilder(value.Length + 16);
            foreach (char c in value)
            {
                switch (c)
                {
                    case '"': builder.Append("\\\""); break;
                    case '\\': builder.Append("\\\\"); break;
                    case '\b': builder.Append("\\b"); break;
                    case '\f': builder.Append("\\f"); break;
                    case '\n': builder.Append("\\n"); break;
                    case '\r': builder.Append("\\r"); break;
                    case '\t': builder.Append("\\t"); break;
                    default:
                        if (c < 32) builder.Append("\\u").Append(((int)c).ToString("x4"));
                        else builder.Append(c);
                        break;
                }
            }
            return builder.ToString();
        }

        private static string DetectInstallPath()
        {
            foreach (Process process in Process.GetProcessesByName(AppProcessName))
            {
                try
                {
                    string candidate = process.MainModule.FileName;
                    if (File.Exists(candidate)) return candidate;
                }
                catch
                {
                }
                finally
                {
                    process.Dispose();
                }
            }

            string[] uninstallPaths =
            {
                @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
                @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
            };
            foreach (string subPath in uninstallPaths)
            {
                string candidate = FindInUninstall(Registry.CurrentUser, subPath);
                if (!String.IsNullOrEmpty(candidate)) return candidate;
                candidate = FindInUninstall(Registry.LocalMachine, subPath);
                if (!String.IsNullOrEmpty(candidate)) return candidate;
            }

            var candidates = new List<string>();
            candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Deadlock Mod Manager", "deadlock-mod-manager.exe"));
            candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Deadlock Mod Manager", "deadlock-mod-manager.exe"));
            candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Deadlock Mod Manager", "deadlock-mod-manager.exe"));
            candidates.Add(@"C:\软件\Deadlock Mod Manager\deadlock-mod-manager.exe");
            foreach (string candidate in candidates)
            {
                if (File.Exists(candidate)) return candidate;
            }
            return null;
        }

        private static string FindInUninstall(RegistryKey hive, string subPath)
        {
            try
            {
                using (RegistryKey root = hive.OpenSubKey(subPath))
                {
                    if (root == null) return null;
                    foreach (string name in root.GetSubKeyNames())
                    {
                        try
                        {
                            using (RegistryKey item = root.OpenSubKey(name))
                            {
                                if (item == null) continue;
                                string displayName = item.GetValue("DisplayName") as string;
                                if (String.IsNullOrEmpty(displayName) ||
                                    displayName.IndexOf("Deadlock Mod Manager", StringComparison.OrdinalIgnoreCase) < 0)
                                {
                                    continue;
                                }
                                string installLocation = NormalizeRegistryPath(item.GetValue("InstallLocation") as string);
                                if (!String.IsNullOrEmpty(installLocation))
                                {
                                    string candidate = Path.Combine(installLocation, "deadlock-mod-manager.exe");
                                    if (File.Exists(candidate)) return Path.GetFullPath(candidate);
                                }
                                string icon = NormalizeRegistryPath(item.GetValue("DisplayIcon") as string);
                                if (!String.IsNullOrEmpty(icon) && File.Exists(icon)) return Path.GetFullPath(icon);
                            }
                        }
                        catch
                        {
                        }
                    }
                }
            }
            catch
            {
            }
            return null;
        }

        private static string NormalizeRegistryPath(string raw)
        {
            if (String.IsNullOrWhiteSpace(raw)) return null;
            string value = raw.Trim();
            if (value.StartsWith("\"", StringComparison.Ordinal))
            {
                int end = value.IndexOf('"', 1);
                if (end > 1) value = value.Substring(1, end - 1);
            }
            else
            {
                int exe = value.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
                if (exe >= 0) value = value.Substring(0, exe + 4);
            }
            return value.Trim();
        }

        private void AppendLog(string message)
        {
            if (logBox.InvokeRequired)
            {
                logBox.Invoke(new Action<string>(AppendLog), message);
                return;
            }
            logBox.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + message + Environment.NewLine);
            logBox.SelectionStart = logBox.TextLength;
            logBox.ScrollToCaret();
            Application.DoEvents();
        }
    }
}
