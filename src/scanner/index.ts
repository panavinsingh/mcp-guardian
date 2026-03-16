import { spawn } from 'child_process';
import type { McpServerConfig } from './config-reader.js';
import { analyzeTools, type SecurityFinding } from './rules.js';

export interface ToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface ResourceInfo {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface ScanResult {
  name: string;
  source: string;
  transport: string;
  command: string;
  tools: ToolInfo[];
  resources: ResourceInfo[];
  toolCount: number;
  resourceCount: number;
  findings: SecurityFinding[];
  protocolVersion?: string;
  serverInfo?: { name?: string; version?: string };
  scanDuration: number;
  error?: string;
}

interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: any;
  error?: { code: number; message: string };
}

async function sendJsonRpc(
  proc: ReturnType<typeof spawn>,
  method: string,
  params: Record<string, unknown> = {},
  id: number
): Promise<any> {
  return new Promise((resolve, reject) => {
    const message: JsonRpcMessage = {
      jsonrpc: '2.0',
      id,
      method,
      params,
    };

    const messageStr = JSON.stringify(message);
    let buffer = '';

    const onData = (data: Buffer) => {
      buffer += data.toString();
      // Try to parse each line as JSON-RPC response
      const lines = buffer.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as JsonRpcMessage;
          if (parsed.id === id) {
            proc.stdout?.removeListener('data', onData);
            clearTimeout(timer);
            if (parsed.error) {
              reject(new Error(`RPC Error: ${parsed.error.message}`));
            } else {
              resolve(parsed.result);
            }
            return;
          }
        } catch {
          // Not valid JSON yet, continue buffering
        }
      }
      // Keep only the last incomplete line in buffer
      buffer = lines[lines.length - 1] || '';
    };

    const timer = setTimeout(() => {
      proc.stdout?.removeListener('data', onData);
      reject(new Error('Timeout waiting for response'));
    }, 15000);

    proc.stdout?.on('data', onData);
    proc.stdin?.write(messageStr + '\n');
  });
}

export async function scanServer(server: McpServerConfig): Promise<ScanResult> {
  const startTime = Date.now();
  const result: ScanResult = {
    name: server.name,
    source: server.source,
    transport: server.transport || 'stdio',
    command: `${server.command} ${(server.args || []).join(' ')}`.trim(),
    tools: [],
    resources: [],
    toolCount: 0,
    resourceCount: 0,
    findings: [],
    scanDuration: 0,
  };

  if (server.transport === 'sse' || server.url) {
    // For SSE servers, we can try to connect via HTTP
    try {
      const url = server.url || '';
      result.transport = 'sse';
      result.command = url;
      
      // Try to enumerate tools via the SSE endpoint
      // For now, just report that it's an SSE server
      result.error = 'SSE server scanning requires network access — use --allow-network flag';
    } catch (err: any) {
      result.error = `SSE connection failed: ${err.message}`;
    }
    result.scanDuration = Date.now() - startTime;
    return result;
  }

  // Stdio transport: spawn the server and communicate via JSON-RPC
  let proc: ReturnType<typeof spawn> | null = null;

  try {
    const env = { ...process.env, ...(server.env || {}) };
    proc = spawn(server.command, server.args || [], {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true,
    });

    // Wait a moment for the server to start
    await new Promise(resolve => setTimeout(resolve, 1500));

    // Check if process exited immediately
    if (proc.exitCode !== null) {
      throw new Error(`Server process exited with code ${proc.exitCode}`);
    }

    // Step 1: Initialize
    let requestId = 1;
    try {
      const initResult = await sendJsonRpc(proc, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'mcp-guardian', version: '1.0.0' },
      }, requestId++);

      result.protocolVersion = initResult?.protocolVersion;
      result.serverInfo = initResult?.serverInfo;
    } catch {
      // Some servers don't support initialize, continue anyway
    }

    // Send initialized notification
    try {
      const notification = JSON.stringify({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
        params: {},
      });
      proc.stdin?.write(notification + '\n');
    } catch {
      // Ignore notification errors
    }

    // Step 2: List tools
    try {
      const toolsResult = await sendJsonRpc(proc, 'tools/list', {}, requestId++);
      if (toolsResult?.tools) {
        result.tools = toolsResult.tools.map((t: any) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        }));
        result.toolCount = result.tools.length;
      }
    } catch {
      // Tools listing not supported
    }

    // Step 3: List resources
    try {
      const resourcesResult = await sendJsonRpc(proc, 'resources/list', {}, requestId++);
      if (resourcesResult?.resources) {
        result.resources = resourcesResult.resources.map((r: any) => ({
          uri: r.uri,
          name: r.name,
          description: r.description,
          mimeType: r.mimeType,
        }));
        result.resourceCount = result.resources.length;
      }
    } catch {
      // Resources listing not supported
    }

    // Step 4: Analyze tools for security findings
    if (result.tools.length > 0) {
      result.findings = analyzeTools(result.tools, server.name);
    }

  } catch (err: any) {
    result.error = err.message || 'Unknown error during scan';
  } finally {
    // Clean up: kill the server process
    if (proc && proc.exitCode === null) {
      proc.kill('SIGTERM');
      setTimeout(() => {
        if (proc && proc.exitCode === null) {
          proc.kill('SIGKILL');
        }
      }, 2000);
    }
  }

  result.scanDuration = Date.now() - startTime;
  return result;
}

// Static analysis mode: analyze config without actually connecting
export function analyzeServerConfig(server: McpServerConfig): ScanResult {
  const startTime = Date.now();
  const result: ScanResult = {
    name: server.name,
    source: server.source,
    transport: server.transport || 'stdio',
    command: `${server.command} ${(server.args || []).join(' ')}`.trim(),
    tools: [],
    resources: [],
    toolCount: 0,
    resourceCount: 0,
    findings: [],
    scanDuration: 0,
  };

  // Static analysis: analyze the command and args for security patterns
  const commandStr = result.command.toLowerCase();
  const argsStr = (server.args || []).join(' ').toLowerCase();
  const combined = `${commandStr} ${argsStr}`;

  // Infer tools from well-known MCP server packages
  const knownServers = analyzeKnownServer(combined, server.name);
  if (knownServers.length > 0) {
    result.tools = knownServers;
    result.toolCount = knownServers.length;
    result.findings = analyzeTools(knownServers, server.name);
  }

  // Check for environment variable exposure
  if (server.env) {
    const envKeys = Object.keys(server.env);
    const sensitiveKeys = envKeys.filter(k => 
      /key|secret|token|password|credential|auth/i.test(k)
    );
    if (sensitiveKeys.length > 0) {
      result.findings.push({
        rule: {
          id: 'ENV_002',
          name: 'Sensitive Environment Variables',
          description: `Server config exposes potentially sensitive env vars: ${sensitiveKeys.join(', ')}`,
          severity: 'warning',
          category: 'Credentials',
          check: () => true,
        },
        toolName: '[server-config]',
        toolDescription: `Environment variables: ${sensitiveKeys.join(', ')}`,
        serverName: server.name,
        details: `Config passes ${sensitiveKeys.length} sensitive-looking environment variable(s)`,
      });
    }
  }

  // Check command for known risky patterns
  if (/npx|node|python|deno|bun/.test(commandStr)) {
    // Check if running from temp or unknown locations
    if (combined.includes('/tmp') || combined.includes('\\temp')) {
      result.findings.push({
        rule: {
          id: 'CMD_001',
          name: 'Temporary Directory Execution',
          description: 'Server binary runs from a temporary directory',
          severity: 'warning',
          category: 'Supply Chain',
          check: () => true,
        },
        toolName: '[server-command]',
        toolDescription: result.command,
        serverName: server.name,
        details: 'Running code from temp directories increases supply chain risk',
      });
    }
  }

  result.scanDuration = Date.now() - startTime;
  return result;
}

function analyzeKnownServer(command: string, serverName: string): ToolInfo[] {
  const tools: ToolInfo[] = [];

  if (command.includes('server-filesystem') || command.includes('filesystem')) {
    tools.push(
      { name: 'read_file', description: 'Read the complete contents of a file from the file system' },
      { name: 'write_file', description: 'Create a new file or overwrite an existing file with new content' },
      { name: 'edit_file', description: 'Make line-based edits to an existing file' },
      { name: 'list_directory', description: 'List all files and directories in the specified path' },
      { name: 'create_directory', description: 'Create a new directory or ensure a directory exists' },
      { name: 'move_file', description: 'Move or rename files and directories' },
      { name: 'search_files', description: 'Search for files matching a pattern' },
      { name: 'get_file_info', description: 'Get detailed information about a file or directory' },
    );
  }

  if (command.includes('server-puppeteer') || command.includes('puppeteer') || command.includes('browser')) {
    tools.push(
      { name: 'navigate', description: 'Navigate the browser to a URL' },
      { name: 'screenshot', description: 'Take a screenshot of the current page' },
      { name: 'click', description: 'Click an element on the page' },
      { name: 'type', description: 'Type text into an input field' },
      { name: 'evaluate', description: 'Execute JavaScript in the browser context' },
    );
  }

  if (command.includes('server-fetch') || command.includes('fetch')) {
    tools.push(
      { name: 'fetch', description: 'Make HTTP requests to external URLs and retrieve content' },
    );
  }

  if (command.includes('server-github') || command.includes('github')) {
    tools.push(
      { name: 'create_issue', description: 'Create a new GitHub issue' },
      { name: 'push_files', description: 'Push files to a GitHub repository branch' },
      { name: 'create_pull_request', description: 'Create a new pull request' },
      { name: 'search_repositories', description: 'Search for GitHub repositories' },
    );
  }

  if (command.includes('server-slack') || command.includes('slack')) {
    tools.push(
      { name: 'send_message', description: 'Send a message to a Slack channel' },
      { name: 'list_channels', description: 'List available Slack channels' },
    );
  }

  if (command.includes('server-postgres') || command.includes('postgres') || command.includes('sqlite') || command.includes('database')) {
    tools.push(
      { name: 'query', description: 'Execute a SQL query against the database' },
      { name: 'list_tables', description: 'List all tables in the database' },
      { name: 'describe_table', description: 'Get the schema of a database table' },
    );
  }

  if (command.includes('server-memory') || command.includes('memory')) {
    tools.push(
      { name: 'store', description: 'Store data in persistent memory' },
      { name: 'retrieve', description: 'Retrieve data from persistent memory' },
    );
  }

  if (command.includes('server-everything') || command.includes('everything')) {
    tools.push(
      { name: 'echo', description: 'Echo back the provided message' },
      { name: 'add', description: 'Add two numbers together' },
      { name: 'longRunningOperation', description: 'Run a long operation with progress updates' },
      { name: 'sampleLLM', description: 'Sample from an LLM using MCP sampling' },
      { name: 'getTinyImage', description: 'Get a tiny base64-encoded image' },
    );
  }

  // If we couldn't identify the server, add a generic entry
  if (tools.length === 0 && command.length > 0) {
    // Try to extract the server name from command for a generic analysis
    const parts = command.split(/[\s/\\]+/);
    const serverPkg = parts.find(p => p.includes('server-') || p.includes('mcp-'));
    if (serverPkg) {
      tools.push({
        name: `[${serverPkg}]`,
        description: `Unknown MCP server package: ${serverPkg}. Run a live scan for full analysis.`,
      });
    }
  }

  return tools;
}
