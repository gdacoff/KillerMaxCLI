<div align="center">
  <h1>🔴 KillerMaxCLI Exterm</h1>
  <p><b>Two AI agents. One workspace. One development workflow.</b></p>

  <img src="https://img.shields.io/badge/Node.js-24%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 24+" />
  <img src="https://img.shields.io/badge/JavaScript-323330?style=for-the-badge&logo=javascript&logoColor=F7DF1E" alt="JavaScript" />
  <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" />
  <img src="https://img.shields.io/badge/Three.js-151515?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js" />
  <br><br>
  <img src="https://img.shields.io/badge/Version-0.1.0-b40e2e?style=for-the-badge" alt="Version 0.1.0" />
  <img src="https://img.shields.io/badge/Status-Public_Beta-e3a52b?style=for-the-badge" alt="Public Beta" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/Source_Code-Open_Source-2ea44f?style=for-the-badge&logo=github&logoColor=white" alt="Open Source" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Windows" />

  <br><br>
  <a href="#-download"><img src="https://img.shields.io/badge/Install-KIL_in_PowerShell-d41843?style=for-the-badge&logo=windowsterminal&logoColor=white" alt="Install KIL in PowerShell" /></a>
  <a href="https://github.com/gdacoff/KillerMaxCLI/releases/download/v0.1.0-beta.2/KillerMaxCLI-0.1.0-beta.2-win-x64-Setup.exe"><img src="https://img.shields.io/badge/Download-MAX_Desktop_Setup-701b37?style=for-the-badge&logo=windows&logoColor=white" alt="Download Desktop Setup" /></a>

  <p><a href="#-features">Features</a> · <a href="#-interface-gallery">Gallery</a> · <a href="#-getting-started">Getting started</a> · <a href="#-terminal-commands">Commands</a></p>
</div>

---

## 📥 Download

### KIL — command-line only

Open PowerShell and run this one command. No Setup.exe, Desktop, administrator access, or separate Node.js installation required:

```powershell
irm https://raw.githubusercontent.com/gdacoff/KillerMaxCLI/main/install.ps1 | iex
```

After installation:

```powershell
kil --version
kil
```

The [installer script](install.ps1) is readable here. It retrieves the pinned Windows x64 runtime from GitHub Releases and verifies its SHA-256 before extraction. It adds only its own installation folder to your user PATH. Review the script before executing it.

### MAX Desktop — graphical edition

**[Download Desktop Setup.exe](https://github.com/gdacoff/KillerMaxCLI/releases/download/v0.1.0-beta.2/KillerMaxCLI-0.1.0-beta.2-win-x64-Setup.exe)** — includes the graphical application, 2D/3D Scene Studio and terminal launcher.

The Windows Setup.exe is for the Desktop edition only. The console-only edition installs through PowerShell.

[Desktop release and checksum](https://github.com/gdacoff/KillerMaxCLI/releases/tag/v0.1.0-beta.2) · [CLI runtime checksum](https://github.com/gdacoff/KillerMaxCLI/releases/download/v0.1.0-beta.1/SHA256SUMS-CLI-RUNTIME.txt) · Windows 10/11 x64

---
## 📝 About the Project

**KillerMaxCLI (MAX)** is a local AI coding orchestrator that lets two independently configurable CLI agents work on a single project. Instead of switching between multiple tools or manually copying an AI-generated plan, MAX passes the plan from an architect to a developer.

Both the interactive terminal and the graphical Desktop use the same project configuration, conversations and workspace. Start a task in the terminal, switch to Desktop and continue in the same project.

## ⚙️ How It Works

```text
                         Your task
                             │
                             ▼
                     KillerMaxCLI
                             │
                    ┌────────┴────────┐
                    │                 │
                 Lead            Coder
              (Architect)      (Developer)
                    │                 ▲
                    └── Task plan ────┘
                             │
                             ▼
                 Code, changes and results

              Terminal  ⇄  Shared workspace  ⇄  Desktop
```

- **Lead:** examines the task, identifies what should change and prepares an implementation plan.
- **Coder:** receives the task and plan, works in the project and reports the result.
- **Ensemble:** optionally runs multiple configured assistants in parallel for a broader analysis.

## ✨ Features

* 🧠 **Dual-agent orchestration:** assign different CLI engines and models to Lead and Coder or run either role individually.
* 🖥️ **One workspace, two interfaces:** shared sessions, settings, role selection and task progress across Desktop and terminal.
* 🔌 **Native CLI connections:** use the provider's own login and model catalogue without entering passwords in MAX.
* 🎚️ **Model controls:** independent model selection and supported Codex reasoning levels, with account-plan eligibility checks.
* 📊 **Usage dashboard:** available quotas, reset windows, API balances and cost estimates; missing provider data is shown as unknown, not zero.
* ⚡ **DeepWork & Economy:** iterative coding with time and estimated budget limits; compact prompts reduce repeated output.
* 🛡️ **Checkpoints & code review:** save workspace snapshots, inspect changes, restore earlier states and check common code issues.
* 🎨 **2D/3D Scene Studio:** build animated custom backgrounds with geometry, layers, materials, lighting, text, imported images and direct mouse manipulation.
* 🧩 **Extensions:** reusable skills and plugins for project-specific workflows.

## 🔌 Supported CLI Engines

| Engine | Command / MAX ID |
| --- | --- |
| Google Antigravity | `agy` |
| OpenCode | `opencode` |
| Claude Code | `claude` |
| OpenAI Codex | `codex` |
| Cursor Agent | `agent` / `cursor` |
| GitHub Copilot CLI | `copilot` |
| Kimi CLI | `kimi` |

Install the engines you want to use separately. Any two supported engines can be assigned to the team. MAX uses existing native authentication; it does not provide model subscriptions or free API credits.

The availability of model lists, reasoning levels and usage statistics depends on the installed CLI, provider and account. A confirmed login does not guarantee that a particular model is available for inference.

## 📸 Interface Gallery

<div align="center">
  <img src="docs/images/desktop.png" width="1000" alt="KillerMaxCLI Desktop home screen with the crimson theme" />
  <p><i>Desktop — conversations, team configuration and coding tools</i></p>
  <img src="docs/images/connections.png" width="1000" alt="Lead and Coder connection diagnostics in the demonstration workspace" />
  <p><i>Team diagnostics — native CLI metadata and offline handoff check (demo data)</i></p>
  <img src="docs/images/studio.png" width="1000" alt="KillerMaxCLI 2D and 3D Scene Studio, with an editable red ribbon" />
  <p><i>Scene Studio — real-time materials, layer editing and direct manipulation</i></p>
  <img src="docs/images/setup-artwork.png" width="300" alt="Crimson MAX installer side-panel artwork" />
  <p><i>Custom Windows Setup artwork</i></p>
</div>

## 🚀 Getting Started

### Option A — Standalone KIL (terminal only)

1. Open a regular PowerShell terminal. Run the command from [Download](#-download).
2. Open your project directory and run `kil`. The command installer includes Node.js and does not install Desktop.
3. In the interactive terminal, enter `/setup` to choose your Lead and Coder.

```powershell
kil --help
kil doctor
cd "D:\My Project"
kil
```

To install in a custom directory instead of the default per-user location:

```powershell
$env:KILLERMAX_INSTALL_DIR = "D:\KillerMaxCLI-Terminal"
irm https://raw.githubusercontent.com/gdacoff/KillerMaxCLI/main/install.ps1 | iex
```

If `kil` is not found, reopen your terminal and check `Get-Command kil -All`. If an older command takes precedence, use the installed executable directly (change the path if you selected another installation folder):

```powershell
& "$env:LOCALAPPDATA\Programs\KillerMaxCLI-Terminal\kil.exe" --help
```

To remove the command-installed CLI:

```powershell
irm https://raw.githubusercontent.com/gdacoff/KillerMaxCLI/main/uninstall.ps1 | iex
```

If you installed into a custom directory, set `KILLERMAX_INSTALL_DIR` to that same directory first. The uninstaller removes only recorded application files and the owned PATH entry. Projects and provider credentials are untouched.

### Option B — MAX Desktop

1. Download [MAX Desktop Setup.exe](https://github.com/gdacoff/KillerMaxCLI/releases/download/v0.1.0-beta.2/KillerMaxCLI-0.1.0-beta.2-win-x64-Setup.exe) and run it.
2. Choose the installation folder and optional desktop shortcuts.
3. Open **MAX Desktop** from Start, then select your project folder. Use the same folder in both interfaces to share the same sessions and settings.

To switch the Desktop interface to English, open Appearance in the top toolbar (next to 2D/3D Scenes), choose Font & language, then English.

The full edition includes a Terminal shortcut but does not modify PATH. For the standalone global `kil` command, use Option A.

### Connect the AI engines (both editions)

1. Install the supported provider CLI(s) you want to use separately. MAX does not install or sell provider subscriptions.
2. Open **CLI Settings** in Desktop or enter `/setup` in the interactive terminal.
3. Select an engine for Lead and Coder, sign in through the native provider CLI if needed, recheck, and select a model or the native default.
4. Run the offline team check before your first real task. In the console, `kil doctor` uses local fixtures and `kil doctor connections` reads available provider metadata. Neither sends a generation request.

MAX reuses native CLI authentication and saves project-local settings. Actual model access and costs depend on the provider and account.
## ⌨️ Terminal Commands

These slash commands work in the interactive terminal.

| Command | Description |
| --- | --- |
| `/team <task>` | Run Lead and Coder in sequence |
| `/lead <task>` / `/coder <task>` | Run a single role |
| `/ensemble <task>` | Request parallel assistant responses |
| `/setup` | Configure the two CLI roles |
| `/models` / `/roles` | Select models and role settings |
| `/connections` | Check native CLI connection metadata |
| `/usage` | Inspect quotas, balances and reported usage |
| `/deepwork 15m 0.50 <task>` | Iterative work with time and estimated cost limits |
| `/checkpoint <name>` | Save a snapshot of the workspace |
| `/checkpoints` / `/diff` | List snapshots or inspect changes |
| `/undo <id>` | Restore a snapshot with an automatic backup |
| `/judge` / `/audit` | Review added code lines or a local HTML build |
| `/new` / `/sessions` / `/open <id>` | Manage local conversations |
| `/sync` / `/stop` | Refresh the shared session or stop a selected task |

In Desktop, `/teamcheck` opens team diagnostics and offline handoff checks. In a terminal, run `kil.exe doctor` from the installation folder or invoke it by its full path.

The standalone edition installs `kil.exe` and adds its own user PATH entry. The full edition includes `KillerMax.exe`, `kil.exe`, and `kil-desktop.cmd`. Both editions use the same workspace configuration and session format.

## 🛠️ Technology & Testing

Node.js orchestration and adapters, React + Vite Desktop UI, and Three.js/WebGL scene rendering. The beta has passed 194 core tests and installed-app offline browser checks covering setup, synchronization, scene editing and save/reopen. The local offline doctor uses test processes, not real provider inference.

## 🛠️ Build from Source

The project is open source. Contributions, bug reports and improvements are welcome.

### Prerequisites

- Node.js 24+ and npm
- Git
- Microsoft Edge on Windows for Desktop and browser tests

```powershell
git clone https://github.com/gdacoff/KillerMaxCLI.git
cd KillerMaxCLI
npm ci --ignore-scripts
npm --prefix desktop ci --ignore-scripts
npm run build
npm run start
```

To open the Desktop interface from the source checkout:

```powershell
npm run desktop
```

### Testing

```powershell
npm test
npm run test:release
npm run test:studio-ux
npm run test:studio-engine
```

The automated suite uses isolated workspaces and simulated providers. No model subscription is required for these offline tests.

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and localization guidance, and [installer/README.md](installer/README.md) for producing distributable Desktop Setup and the command-line runtime.
## 🔒 Security & Project Status

MAX is a local development tool, not a sandbox. The connected agents may modify files and execute commands in the selected workspace. Use it with projects and providers you trust, checkpoint important work, and keep independent backups. Project JavaScript plugins are disabled by default unless explicitly opted in.

The current version is a **Windows x64 public beta**. Provider-specific usage and pricing may be unavailable or estimated, so an estimated budget is not a guarantee of billed cost.

Download the Desktop installer or the CLI runtime and their respective SHA-256 files from the [release page](https://github.com/gdacoff/KillerMaxCLI/releases/tag/v0.1.0-beta.2). The original KillerMaxCLI source is released under the [MIT License](LICENSE). Third-party components retain their original licenses; see [Third-Party Notices](THIRD_PARTY_NOTICES.md) and the bundled license files.

## 📄 License

KillerMaxCLI is open source under the [MIT License](LICENSE). Third-party libraries and assets retain their respective licenses.

## 💬 Contact

<a href="https://github.com/gdacoff">
  <img src="https://img.shields.io/badge/GitHub-gdacoff-181717?style=flat-square&logo=github&logoColor=white" alt="GitHub" />
</a>
<a href="https://discord.com/users/846024512611942401">
  <img src="https://img.shields.io/badge/Discord-8A2BE2?style=flat-square&logo=discord&logoColor=white" alt="Discord" />
</a>

---

<div align="center">
  <i>Developed with ❤️ by <b>KillerZero_11</b></i>
</div>
