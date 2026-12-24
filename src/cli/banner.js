import { ACCENT, BOLD, DIM, RESET, colorEnabled } from './ui.js';
import { displayWidth, clipLine } from './terminalLayout.js';

const RED = ACCENT;
const GAP = '   ';
const VERSION = 'v0.1.0';

const LOGO = [
  '▀▄                     ▄▀',
  '  ▀▄▄               ▄▄▀',
  '    ▀▀▄▄▄       ▄▄▄▀▀',
  '        ▀█▄   ▄█▀',
  '        ▄█▀   ▀█▄',
  '         ▀█▄ ▄█▀',
  '           ▀█▀',
];

function roleSummary(role) {
  if (!role || typeof role !== 'object') return 'not configured';
  const tool = typeof role.tool === 'string' && role.tool ? role.tool : 'unknown';
  const model = typeof role.model === 'string' && role.model ? role.model : 'unknown';
  return `${tool} (${model})`;
}

function readRole(config, name) {
  if (config && typeof config.getRole === 'function') {
    return config.getRole(name) ?? null;
  }
  const roles = config && typeof config === 'object' ? config.roles : null;
  const role = roles && typeof roles === 'object' ? roles[name] : null;
  return role && typeof role === 'object' ? role : null;
}

export function buildBanner(config, workspacePath = process.cwd(), { cols = process.stdout.isTTY ? Math.max(1,(process.stdout.columns || 80)-1) : Infinity, color: colorize = colorEnabled() } = {}) {
  const paint = (code, text) => (colorize ? `${code}${text}${RESET}` : text);

  const entries = [
    ['Lead', roleSummary(readRole(config, 'lead'))],
    ['Coder', roleSummary(readRole(config, 'coder'))],
    ['Workspace', String(workspacePath || process.cwd())],
  ];
  const labelWidth = Math.max(...entries.map(([label]) => label.length)) + 2;

  const infoLines = [
    paint(BOLD, `KillerMax CLI ${VERSION}`),
    ...entries.map(([label, value]) => `${paint(RED, '●')} ${paint(DIM, (label + ':').padEnd(labelWidth))}${value}`),
  ];

  const logoWidth = Math.max(...LOGO.map(displayWidth));
  const hint = paint(DIM, "Type /help for commands or enter your prompt.");
  const clip = line => Number.isFinite(cols) ? clipLine(line,cols,{color:colorize}) : line;
  if (cols < logoWidth + 34) {
    const compact = [paint(RED, cols >= logoWidth ? LOGO[LOGO.length-1] : "V"), ...infoLines, "", hint];
    return compact.map(clip).join("\n");
  }
  const height = Math.max(LOGO.length, infoLines.length);
  const logoOffset = Math.floor((height - LOGO.length) / 2);
  const infoOffset = Math.floor((height - infoLines.length) / 2);

  const lines = [];
  for (let index = 0; index < height; index += 1) {
    const logoIndex = index - logoOffset;
    const infoIndex = index - infoOffset;
    const hasLogo = logoIndex >= 0 && logoIndex < LOGO.length;
    const hasInfo = infoIndex >= 0 && infoIndex < infoLines.length;

    if (!hasLogo && !hasInfo) {
      lines.push('');
      continue;
    }
    if (!hasInfo) {
      lines.push(paint(RED, LOGO[logoIndex]));
      continue;
    }

    const padding = hasLogo ? ' '.repeat(logoWidth - displayWidth(LOGO[logoIndex])) : ' '.repeat(logoWidth);
    const left = hasLogo ? paint(RED, LOGO[logoIndex]) : '';
    lines.push(`${left}${padding}${GAP}${infoLines[infoIndex]}`.replace(/[ \t]+$/, ''));
  }

  lines.push('');
  lines.push(paint(DIM, 'Type /help for commands or enter your prompt.'));

  return lines.map(clip).join('\n');
}

export function printBanner(config, workspacePath = process.cwd()) {
  const banner = buildBanner(config, workspacePath);
  console.log(banner);
  return banner;
}

export default printBanner;
