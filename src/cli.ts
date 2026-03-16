#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import gradientString from 'gradient-string';
import { scanCommand } from './commands/scan.js';
import { dashboardCommand } from './commands/dashboard.js';
import { monitorCommand } from './commands/monitor.js';

const VERSION = '1.0.0';

const BANNER = `
 ███╗   ███╗ ██████╗██████╗        
 ████╗ ████║██╔════╝██╔══██╗       
 ██╔████╔██║██║     ██████╔╝       
 ██║╚██╔╝██║██║     ██╔═══╝        
 ██║ ╚═╝ ██║╚██████╗██║            
 ╚═╝     ╚═╝ ╚═════╝╚═╝            
  ██████╗ ██╗   ██╗ █████╗ ██████╗ ██████╗ ██╗ █████╗ ███╗   ██╗
 ██╔════╝ ██║   ██║██╔══██╗██╔══██╗██╔══██╗██║██╔══██╗████╗  ██║
 ██║  ███╗██║   ██║███████║██████╔╝██║  ██║██║███████║██╔██╗ ██║
 ██║   ██║██║   ██║██╔══██║██╔══██╗██║  ██║██║██╔══██║██║╚██╗██║
 ╚██████╔╝╚██████╔╝██║  ██║██║  ██║██████╔╝██║██║  ██║██║ ╚████║
  ╚═════╝  ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═╝╚═════╝ ╚═╝╚═╝  ╚═╝╚═╝  ╚═══╝
`;

const gradient = gradientString(['#00ff87', '#60efff', '#0061ff']);

function showBanner(): void {
  console.log(gradient(BANNER));
  console.log(
    chalk.dim('  v' + VERSION + '  •  ') +
    chalk.white('MCP server security scanner') +
    chalk.dim('  •  ') +
    chalk.hex('#00ff87')('github.com/panavinsingh/mcp-guardian')
  );
  console.log();
}

const program = new Command();

program
  .name('mcp-guardian')
  .description('Security scanner, traffic monitor, and dashboard for MCP servers')
  .version(VERSION)
  .hook('preAction', () => {
    showBanner();
  });

program
  .command('scan')
  .description('Scan your MCP servers for security vulnerabilities')
  .option('-c, --config <path>', 'Path to MCP config file')
  .option('-f, --format <type>', 'Output format: terminal, json', 'terminal')
  .option('--no-color', 'Disable colored output')
  .option('--severity <level>', 'Minimum severity to report: info, warning, critical', 'info')
  .action(scanCommand);

program
  .command('monitor')
  .description('Monitor MCP server traffic in real-time')
  .option('-c, --config <path>', 'Path to MCP config file')
  .option('-s, --server <name>', 'Specific server to monitor')
  .option('--json', 'Output in JSON format')
  .action(monitorCommand);

program
  .command('dashboard')
  .description('Launch the web dashboard for visual monitoring')
  .option('-p, --port <number>', 'Dashboard port', '4173')
  .option('--no-open', 'Don\'t auto-open browser')
  .action(dashboardCommand);

program.parse();
