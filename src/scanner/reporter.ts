import chalk from 'chalk';
import boxen from 'boxen';
import type { SecurityFinding, Severity } from './rules.js';
import { calculateSecurityScore, getCategorySummary } from './rules.js';

interface ServerScanResult {
  name: string;
  source: string;
  transport: string;
  command: string;
  toolCount: number;
  resourceCount: number;
  findings: SecurityFinding[];
  error?: string;
}

const SEVERITY_ICONS: Record<Severity, string> = {
  critical: '🔴',
  warning: '🟡',
  info: '🔵',
};

const SEVERITY_COLORS: Record<Severity, (text: string) => string> = {
  critical: chalk.red,
  warning: chalk.yellow,
  info: chalk.blue,
};

function renderScoreBar(score: number): string {
  const totalBlocks = 30;
  const filledBlocks = Math.round((score / 100) * totalBlocks);
  const emptyBlocks = totalBlocks - filledBlocks;

  let barColor: (text: string) => string;
  if (score >= 90) barColor = chalk.hex('#00ff87');
  else if (score >= 75) barColor = chalk.hex('#87ff00');
  else if (score >= 60) barColor = chalk.hex('#ffff00');
  else if (score >= 40) barColor = chalk.hex('#ff8700');
  else barColor = chalk.hex('#ff0000');

  const filled = barColor('█'.repeat(filledBlocks));
  const empty = chalk.gray('░'.repeat(emptyBlocks));

  return `${filled}${empty} ${barColor(score.toString() + '/100')}`;
}

function renderGrade(grade: string, color: string): string {
  const gradeArt: Record<string, string[]> = {
    'A': [' █████╗ ', '██╔══██╗', '███████║', '██╔══██║', '██║  ██║', '╚═╝  ╚═╝'],
    'B': ['██████╗ ', '██╔══██╗', '██████╔╝', '██╔══██╗', '██████╔╝', '╚═════╝ '],
    'C': [' ██████╗', '██╔════╝', '██║     ', '██║     ', '╚██████╗', ' ╚═════╝'],
    'D': ['██████╗ ', '██╔══██╗', '██║  ██║', '██║  ██║', '██████╔╝', '╚═════╝ '],
    'F': ['███████╗', '██╔════╝', '█████╗  ', '██╔══╝  ', '██║     ', '╚═╝     '],
  };

  const art = gradeArt[grade] || gradeArt['F'];
  return art.map(line => chalk.hex(color)(line)).join('\n');
}

export function renderServerReport(result: ServerScanResult): string {
  const { score, grade, color } = calculateSecurityScore(result.findings);
  const lines: string[] = [];

  if (result.error) {
    const content = [
      chalk.bold(result.name),
      chalk.dim(`Source: ${result.source}`),
      '',
      chalk.red(`❌ Error: ${result.error}`),
    ].join('\n');

    return boxen(content, {
      padding: 1,
      margin: { top: 0, bottom: 1, left: 0, right: 0 },
      borderColor: 'red',
      borderStyle: 'round',
      title: '⚠️  Server Error',
      titleAlignment: 'left',
    });
  }

  // Header
  lines.push(chalk.bold.white(`🖥  ${result.name}`));
  lines.push(chalk.dim(`   Transport: ${result.transport}  •  Command: ${result.command}`));
  lines.push(chalk.dim(`   Source: ${result.source}`));
  lines.push('');

  // Stats row
  lines.push(
    `   ${chalk.cyan('⚡ Tools:')} ${chalk.white.bold(result.toolCount.toString())}` +
    `    ${chalk.cyan('📦 Resources:')} ${chalk.white.bold(result.resourceCount.toString())}` +
    `    ${chalk.cyan('🛡  Grade:')} ${chalk.hex(color).bold(grade)}`
  );
  lines.push('');

  // Score bar
  lines.push(`   Security Score: ${renderScoreBar(score)}`);
  lines.push('');

  // Findings
  if (result.findings.length === 0) {
    lines.push(chalk.green('   ✅ No security issues detected!'));
  } else {
    const criticals = result.findings.filter(f => f.rule.severity === 'critical');
    const warnings = result.findings.filter(f => f.rule.severity === 'warning');
    const infos = result.findings.filter(f => f.rule.severity === 'info');

    if (criticals.length > 0) {
      lines.push(chalk.red.bold(`   🔴 CRITICAL (${criticals.length}):`));
      for (const finding of criticals) {
        lines.push(chalk.red(`      • [${finding.rule.id}] ${finding.rule.name}`));
        lines.push(chalk.dim(`        Tool: "${finding.toolName}" — ${finding.rule.description}`));
      }
      lines.push('');
    }

    if (warnings.length > 0) {
      lines.push(chalk.yellow.bold(`   🟡 WARNING (${warnings.length}):`));
      for (const finding of warnings) {
        lines.push(chalk.yellow(`      • [${finding.rule.id}] ${finding.rule.name}`));
        lines.push(chalk.dim(`        Tool: "${finding.toolName}" — ${finding.rule.description}`));
      }
      lines.push('');
    }

    if (infos.length > 0) {
      lines.push(chalk.blue.bold(`   🔵 INFO (${infos.length}):`));
      for (const finding of infos) {
        lines.push(chalk.blue(`      • [${finding.rule.id}] ${finding.rule.name}`));
        lines.push(chalk.dim(`        Tool: "${finding.toolName}" — ${finding.rule.description}`));
      }
      lines.push('');
    }
  }

  const content = lines.join('\n');

  return boxen(content, {
    padding: 1,
    margin: { top: 0, bottom: 1, left: 0, right: 0 },
    borderColor: color,
    borderStyle: 'round',
    title: `Security Report — ${grade}`,
    titleAlignment: 'left',
  });
}

export function renderSummaryReport(results: ServerScanResult[]): string {
  const allFindings = results.flatMap(r => r.findings);
  const { score: totalScore, grade: totalGrade, color: totalColor } = calculateSecurityScore(allFindings);

  const criticalCount = allFindings.filter(f => f.rule.severity === 'critical').length;
  const warningCount = allFindings.filter(f => f.rule.severity === 'warning').length;
  const infoCount = allFindings.filter(f => f.rule.severity === 'info').length;
  const totalTools = results.reduce((acc, r) => acc + r.toolCount, 0);
  const totalResources = results.reduce((acc, r) => acc + r.resourceCount, 0);
  const errorCount = results.filter(r => r.error).length;

  const lines: string[] = [];

  // Big grade display
  lines.push('');
  const gradeLines = renderGrade(totalGrade, totalColor).split('\n');
  for (const gradeLine of gradeLines) {
    lines.push(`     ${gradeLine}`);
  }
  lines.push('');
  lines.push(`     ${chalk.hex(totalColor).bold(`Overall Security Grade: ${totalGrade}`)}`);
  lines.push(`     ${renderScoreBar(totalScore)}`);
  lines.push('');
  lines.push(chalk.dim('  ─'.repeat(25)));
  lines.push('');

  // Stats
  lines.push(`  ${chalk.white.bold('📊 Summary')}`);
  lines.push(`     Servers scanned:   ${chalk.white.bold(results.length.toString())}`);
  if (errorCount > 0) {
    lines.push(`     Scan errors:       ${chalk.red.bold(errorCount.toString())}`);
  }
  lines.push(`     Total tools:       ${chalk.white.bold(totalTools.toString())}`);
  lines.push(`     Total resources:   ${chalk.white.bold(totalResources.toString())}`);
  lines.push('');
  lines.push(`  ${chalk.white.bold('🔍 Findings')}`);
  lines.push(`     ${chalk.red(`🔴 Critical:  ${criticalCount}`)}`);
  lines.push(`     ${chalk.yellow(`🟡 Warnings:  ${warningCount}`)}`);
  lines.push(`     ${chalk.blue(`🔵 Info:      ${infoCount}`)}`);
  lines.push('');

  // Category breakdown
  const categories = getCategorySummary(allFindings);
  if (categories.size > 0) {
    lines.push(`  ${chalk.white.bold('📂 Categories')}`);
    for (const [category, counts] of categories) {
      const parts: string[] = [];
      if (counts.critical > 0) parts.push(chalk.red(`${counts.critical} critical`));
      if (counts.warning > 0) parts.push(chalk.yellow(`${counts.warning} warning`));
      if (counts.info > 0) parts.push(chalk.blue(`${counts.info} info`));
      lines.push(`     ${chalk.dim('•')} ${chalk.white(category)}: ${parts.join(', ')}`);
    }
    lines.push('');
  }

  // Recommendations
  if (criticalCount > 0) {
    lines.push(`  ${chalk.red.bold('⚠️  Recommendations')}`);
    lines.push(chalk.dim('     • Review all CRITICAL findings immediately'));
    lines.push(chalk.dim('     • Consider restricting tool access with MCP server permissions'));
    lines.push(chalk.dim('     • Use mcp-guardian monitor to track agent activity'));
    lines.push('');
  }

  const content = lines.join('\n');

  return boxen(content, {
    padding: 1,
    margin: { top: 1, bottom: 0, left: 0, right: 0 },
    borderColor: totalColor,
    borderStyle: 'double',
    title: '🛡️  MCP Guardian — Overall Security Report',
    titleAlignment: 'center',
  });
}

export function renderNoServersFound(): string {
  const content = [
    '',
    chalk.yellow('  No MCP server configurations found!'),
    '',
    chalk.dim('  Searched in:'),
    chalk.dim('    • Claude Desktop config'),
    chalk.dim('    • Cursor config'),
    chalk.dim('    • VS Code / Copilot config'),
    chalk.dim('    • Windsurf config'),
    chalk.dim('    • Cline config'),
    chalk.dim('    • Local project (mcp.json, .mcp.json)'),
    '',
    chalk.white('  To scan a specific config file:'),
    chalk.cyan('    npx mcp-guardian scan --config /path/to/config.json'),
    '',
    chalk.white('  Or create a local ') + chalk.cyan('mcp.json') + chalk.white(' in this directory:'),
    chalk.dim('    {'),
    chalk.dim('      "mcpServers": {'),
    chalk.dim('        "my-server": {'),
    chalk.dim('          "command": "npx",'),
    chalk.dim('          "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]'),
    chalk.dim('        }'),
    chalk.dim('      }'),
    chalk.dim('    }'),
    '',
  ].join('\n');

  return boxen(content, {
    padding: 1,
    margin: 1,
    borderColor: 'yellow',
    borderStyle: 'round',
    title: '🔍 No MCP Servers Found',
    titleAlignment: 'center',
  });
}
