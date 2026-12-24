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
  <img src="https://img.shields.io/badge/Platform-Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Windows" />

  <br><br>
  <a href="https://github.com/gdacoff/KillerMaxCLI/releases/download/v0.1.0-beta.1/KillerMaxCLI-0.1.0-beta.1-win-x64-Setup.exe"><img src="https://img.shields.io/badge/Download-Windows_x64_Setup-c11039?style=for-the-badge&logo=windows&logoColor=white" alt="Download Windows x64 Setup" /></a>

  <p><a href="#-features">Features</a> · <a href="#-interface-gallery">Gallery</a> · <a href="#-getting-started">Getting started</a> · <a href="#-terminal-commands">Commands</a></p>
</div>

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

### Windows installer (recommended)

1. Download **[KillerMaxCLI Setup.exe](https://github.com/gdacoff/KillerMaxCLI/releases/download/v0.1.0-beta.1/KillerMaxCLI-0.1.0-beta.1-win-x64-Setup.exe)** from the [Public Beta release](https://github.com/gdacoff/KillerMaxCLI/releases/tag/v0.1.0-beta.1).
2. Run Setup, choose the installation folder and optional desktop shortcuts. It includes Node.js and the compiled Desktop; no npm setup is needed.
3. Open **MAX Desktop** or **MAX Terminal** from Start and choose your project folder. Install and sign in to the CLI engines you want to use separately.

The installer is per-user, Windows x64, and currently unsigned. Verify its SHA-256 against the checksum file in the release; follow Windows security prompts and do not install if you cannot verify the download.

For terminal access from a project folder, run:

```powershell
& "$env:LOCALAPPDATA\Programs\KillerMaxCLI\kil.exe" --help
& "$env:LOCALAPPDATA\Programs\KillerMaxCLI\kil.exe" doctor
```

If you changed the installation folder, use that path instead. The installer does not change PATH.

### Configure the two agents

1. Open **CLI Settings** in Desktop or enter /setup in the terminal.
2. Select a CLI and sign in using its own terminal if prompted.
3. Choose a model or the CLI default. Select a supported reasoning level if available.
4. Use team diagnostics or the offline doctor before starting real inference.

MAX reuses native CLI authentication, saves workspace-local settings, and does not provide API credits. Provider access, price and inference quality depend on your account.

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

The installed app includes `KillerMax.exe` for Desktop, `kil.exe` for the console, and a `kil-desktop.cmd` terminal helper. Both interfaces use the same local workspace.

## 🛠️ Technology & Testing

Node.js orchestration and adapters, React + Vite Desktop UI, and Three.js/WebGL scene rendering. The beta has passed 194 core tests and installed-app offline browser checks covering setup, synchronization, scene editing and save/reopen. The local offline doctor uses test processes, not real provider inference.

## 🔒 Security & Project Status

MAX is a local development tool, not a sandbox. The connected agents may modify files and execute commands in the selected workspace. Use it with projects and providers you trust, checkpoint important work, and keep independent backups. Project JavaScript plugins are disabled by default unless explicitly opted in.

The current version is a **Windows x64 public beta**. Provider-specific usage and pricing may be unavailable or estimated, so an estimated budget is not a guarantee of billed cost.

Download the Windows installer and SHA-256 checksum from the [release page](https://github.com/gdacoff/KillerMaxCLI/releases/tag/v0.1.0-beta.1). This repository provides documentation and the application release; the development source tree is not published here. Third-party components retain their original licenses; see [Third-Party Notices](THIRD_PARTY_NOTICES.md) and the bundled license files.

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
