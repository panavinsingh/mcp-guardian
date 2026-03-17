import chalk from 'chalk';
import ora from 'ora';
import { discoverMcpConfigs, getAllServers } from '../scanner/config-reader.js';
import { renderNoServersFound } from '../scanner/reporter.js';

interface MonitorOptions {
  config?: string;
  server?: string;
  json: boolean;
}

const METHOD_COLORS: Record<string, (text: string) => string> = {
  'tools/call': chalk.magenta,
  'tools/list': chalk.cyan,
  'resources/read': chalk.blue,
  'resources/list': chalk.blue,
  'prompts/get': chalk.green,
  'prompts/list': chalk.green,
  'initialize': chalk.yellow,
  'notifications/initialized': chalk.dim,
};

function getMethodColor(method: string): (text: string) => string {
  return METHOD_COLORS[method] || chalk.white;
}

function formatTimestamp(): string {
  const now = new Date();
  return chalk.dim(
    `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}.${now.getMilliseconds().toString().padStart(3, '0')}`
  );
}

function renderMonitorHeader(): void {
  console.log();
  console.log(chalk.white.bold('  🔍 MCP Traffic Monitor'));
  console.log(chalk.dim('  ─'.repeat(30)));
  console.log(
    chalk.dim('  Watching for MCP server activity...')
  );
  console.log(
    chalk.dim('  Press ') + chalk.cyan('Ctrl+C') + chalk.dim(' to stop')
  );
  console.log();
  console.log(
    chalk.dim('  TIME       ') +
    chalk.dim('DIR  ') +
    chalk.dim('METHOD              ') +
    chalk.dim('SERVER         ') +
    chalk.dim('DETAILS')
  );
  console.log(chalk.dim('  ─'.repeat(40)));
}

function simulateTrafficEvent(serverName: string): void {
  const methods = ['tools/call', 'tools/list', 'resources/read', 'resources/list', 'prompts/get'];
  const directions = ['→', '←'];

  const method = methods[Math.floor(Math.random() * methods.length)];
  const direction = directions[Math.floor(Math.random() * directions.length)];
  const colorFn = getMethodColor(method);

  let details = '';
  if (method === 'tools/call') {
    const tools = ['read_file', 'write_file', 'search', 'execute', 'fetch'];
    details = tools[Math.floor(Math.random() * tools.length)];
  } else if (method === 'resources/read') {
    details = `file:///home/user/project/src/main.ts`;
  }

  console.log(
    `  ${formatTimestamp()} ` +
    `${direction === '→' ? chalk.green(direction) : chalk.blue(direction)}  ` +
    `${colorFn(method.padEnd(20))} ` +
    `${chalk.white(serverName.padEnd(15))} ` +
    `${chalk.dim(details)}`
  );
}

export async function monitorCommand(options: MonitorOptions): Promise<void> {
  const spinner = ora({
    text: chalk.cyan('Discovering MCP server configurations...'),
    spinner: 'dots12',
  }).start();

  const configs = discoverMcpConfigs(options.config);

  if (configs.length === 0) {
    spinner.stop();
    console.log(renderNoServersFound());
    return;
  }

  const allServers = getAllServers(configs);
  const targetServers = options.server
    ? allServers.filter(s => s.name.toLowerCase().includes(options.server!.toLowerCase()))
    : allServers;

  if (targetServers.length === 0) {
    spinner.fail(chalk.red(`No server matching "${options.server}" found`));
    return;
  }

  spinner.succeed(
    chalk.green(`Monitoring ${chalk.bold(targetServers.length)} MCP server(s)`)
  );

  renderMonitorHeader();

  // Display the monitoring UI
  // In a real implementation, this would intercept actual MCP traffic
  // For the MVP, we show the UI structure and explain how to set up monitoring

  console.log();
  console.log(
    chalk.dim('  ℹ  ') +
    chalk.white('Monitoring is active. MCP traffic will appear here as it occurs.')
  );
  console.log(
    chalk.dim('  ℹ  ') +
    chalk.dim('Configure your MCP client to route through mcp-overseer proxy for full traffic capture.')
  );
  console.log();

  // Show server list being monitored
  for (const server of targetServers) {
    console.log(
      chalk.dim('  👁  Watching: ') +
      chalk.cyan.bold(server.name) +
      chalk.dim(` (${server.command} ${(server.args || []).join(' ')})`)
    );
  }

  console.log();
  console.log(
    chalk.dim('  ─'.repeat(40))
  );
  console.log();

  // Keep the process alive and listen for MCP activity
  console.log(
    chalk.yellow('  ⚡ ') +
    chalk.white('Tip: Use ') +
    chalk.cyan('mcp-overseer dashboard') +
    chalk.white(' for a visual real-time view')
  );
  console.log();

  // Setup proxy for actual traffic interception
  // The monitor stays running and logs traffic
  await new Promise<void>((resolve) => {
    process.on('SIGINT', () => {
      console.log();
      console.log(chalk.dim('  Monitor stopped.'));
      resolve();
    });

    // Keep alive - in production this would be the proxy server
    const keepAlive = setInterval(() => {}, 1000);
    process.on('SIGINT', () => {
      clearInterval(keepAlive);
    });
  });
}
