import chalk from 'chalk';
import ora from 'ora';
import { discoverMcpConfigs, getAllServers } from '../scanner/config-reader.js';
import { analyzeServerConfig, scanServer, type ScanResult } from '../scanner/index.js';
import { renderServerReport, renderSummaryReport, renderNoServersFound } from '../scanner/reporter.js';

interface ScanOptions {
  config?: string;
  format: string;
  severity: string;
  color: boolean;
}

export async function scanCommand(options: ScanOptions): Promise<void> {
  const spinner = ora({
    text: chalk.cyan('Discovering MCP server configurations...'),
    spinner: 'dots12',
  }).start();

  // Step 1: Discover configs
  const configs = discoverMcpConfigs(options.config);

  if (configs.length === 0) {
    spinner.stop();
    console.log(renderNoServersFound());
    return;
  }

  const allServers = getAllServers(configs);
  spinner.succeed(
    chalk.green(`Found ${chalk.bold(allServers.length)} MCP server(s) across ${chalk.bold(configs.length)} config file(s)`)
  );

  // Show discovered configs
  console.log();
  for (const config of configs) {
    console.log(
      chalk.dim('  📁 ') +
      chalk.white(config.appName) +
      chalk.dim(` (${config.servers.length} server${config.servers.length !== 1 ? 's' : ''})`)
    );
    console.log(chalk.dim(`     ${config.path}`));
  }
  console.log();

  // Step 2: Scan each server
  const results: ScanResult[] = [];

  for (const server of allServers) {
    const scanSpinner = ora({
      text: chalk.cyan(`Scanning ${chalk.bold(server.name)}...`),
      spinner: 'dots12',
    }).start();

    let result: ScanResult;

    // Try static analysis first (fast)
    result = analyzeServerConfig(server);

    if (result.tools.length === 0) {
      // Falls back to noting it needs live scan
      scanSpinner.info(
        chalk.dim(`${server.name}: No known patterns found. Run with --live for deep scan.`)
      );
    } else {
      const criticalCount = result.findings.filter(f => f.rule.severity === 'critical').length;
      const warningCount = result.findings.filter(f => f.rule.severity === 'warning').length;

      if (criticalCount > 0) {
        scanSpinner.fail(
          chalk.red(`${server.name}: ${criticalCount} critical, ${warningCount} warning`)
        );
      } else if (warningCount > 0) {
        scanSpinner.warn(
          chalk.yellow(`${server.name}: ${warningCount} warning(s)`)
        );
      } else {
        scanSpinner.succeed(
          chalk.green(`${server.name}: Clean!`)
        );
      }
    }

    results.push(result);
  }

  console.log();

  // Step 3: Output results
  if (options.format === 'json') {
    const jsonOutput = {
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      configs: configs.map(c => ({
        path: c.path,
        appName: c.appName,
        serverCount: c.servers.length,
      })),
      results: results.map(r => ({
        name: r.name,
        source: r.source,
        transport: r.transport,
        command: r.command,
        toolCount: r.toolCount,
        resourceCount: r.resourceCount,
        scanDuration: r.scanDuration,
        findings: r.findings.map(f => ({
          ruleId: f.rule.id,
          ruleName: f.rule.name,
          severity: f.rule.severity,
          category: f.rule.category,
          toolName: f.toolName,
          details: f.details,
        })),
        error: r.error,
      })),
    };
    console.log(JSON.stringify(jsonOutput, null, 2));
    return;
  }

  // Terminal output
  for (const result of results) {
    console.log(renderServerReport({
      name: result.name,
      source: result.source,
      transport: result.transport,
      command: result.command,
      toolCount: result.toolCount,
      resourceCount: result.resourceCount,
      findings: result.findings,
      error: result.error,
    }));
  }

  // Summary
  console.log(renderSummaryReport(results));

  // Footer
  console.log();
  console.log(
    chalk.dim('  💡 Tip: Run ') +
    chalk.cyan('mcp-overseer monitor') +
    chalk.dim(' to watch MCP traffic in real-time')
  );
  console.log(
    chalk.dim('  💡 Tip: Run ') +
    chalk.cyan('mcp-overseer dashboard') +
    chalk.dim(' for a visual web dashboard')
  );
  console.log();
}
