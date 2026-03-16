import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import ora from 'ora';
import { discoverMcpConfigs, getAllServers } from '../scanner/config-reader.js';
import { analyzeServerConfig, type ScanResult } from '../scanner/index.js';
import { renderNoServersFound } from '../scanner/reporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface DashboardOptions {
  port: string;
  open: boolean;
}

export async function dashboardCommand(options: DashboardOptions): Promise<void> {
  const port = parseInt(options.port) || 4173;

  const spinner = ora({
    text: chalk.cyan('Starting MCP Guardian Dashboard...'),
    spinner: 'dots12',
  }).start();

  // Discover and scan servers
  const configs = discoverMcpConfigs();
  const allServers = getAllServers(configs);

  let scanResults: ScanResult[] = [];
  if (allServers.length > 0) {
    scanResults = allServers.map(s => analyzeServerConfig(s));
  }

  // Create Express app
  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server });

  // Serve static dashboard files
  const publicDir = path.join(__dirname, '..', 'dashboard', 'public');
  app.use(express.static(publicDir));

  // API endpoint for scan data
  app.get('/api/scan', (_req, res) => {
    res.json({
      timestamp: new Date().toISOString(),
      configs: configs.map(c => ({
        path: c.path,
        appName: c.appName,
        serverCount: c.servers.length,
      })),
      results: scanResults.map(r => ({
        name: r.name,
        source: r.source,
        transport: r.transport,
        command: r.command,
        toolCount: r.toolCount,
        resourceCount: r.resourceCount,
        tools: r.tools,
        findings: r.findings.map(f => ({
          ruleId: f.rule.id,
          ruleName: f.rule.name,
          severity: f.rule.severity,
          category: f.rule.category,
          description: f.rule.description,
          toolName: f.toolName,
        })),
        error: r.error,
        scanDuration: r.scanDuration,
      })),
    });
  });

  // API endpoint for re-scan
  app.post('/api/rescan', (_req, res) => {
    const freshConfigs = discoverMcpConfigs();
    const freshServers = getAllServers(freshConfigs);
    scanResults = freshServers.map(s => analyzeServerConfig(s));

    // Broadcast to WebSocket clients
    const data = JSON.stringify({ type: 'scan_update', data: scanResults });
    wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    });

    res.json({ success: true, serverCount: freshServers.length });
  });

  // WebSocket for real-time updates
  wss.on('connection', (ws) => {
    // Send initial data
    ws.send(JSON.stringify({
      type: 'initial',
      data: {
        configs: configs.map(c => ({
          path: c.path,
          appName: c.appName,
          serverCount: c.servers.length,
        })),
        results: scanResults,
      },
    }));
  });

  // Serve the dashboard HTML for any non-API route
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  server.listen(port, () => {
    spinner.succeed(chalk.green('MCP Guardian Dashboard is running!'));
    console.log();
    console.log(
      chalk.dim('  ') +
      chalk.white.bold('🌐 Dashboard: ') +
      chalk.cyan.bold.underline(`http://localhost:${port}`)
    );
    console.log(
      chalk.dim('  ') +
      chalk.white.bold('📊 API:       ') +
      chalk.cyan(`http://localhost:${port}/api/scan`)
    );
    console.log();

    if (allServers.length > 0) {
      console.log(
        chalk.dim('  ') +
        chalk.green(`✓ Loaded ${allServers.length} MCP server(s) from ${configs.length} config(s)`)
      );
    } else {
      console.log(
        chalk.dim('  ') +
        chalk.yellow('⚠ No MCP servers found — dashboard will show demo data')
      );
    }

    console.log();
    console.log(
      chalk.dim('  Press ') +
      chalk.cyan('Ctrl+C') +
      chalk.dim(' to stop')
    );
  });

  // Keep alive
  await new Promise<void>((resolve) => {
    process.on('SIGINT', () => {
      console.log();
      console.log(chalk.dim('  Dashboard stopped.'));
      server.close();
      resolve();
    });
  });
}
