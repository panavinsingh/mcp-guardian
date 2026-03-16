import os from 'os';
import path from 'path';
import fs from 'fs';

export interface McpServerConfig {
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  transport?: 'stdio' | 'sse';
  source: string; // which config file it came from
}

export interface McpConfigFile {
  path: string;
  appName: string;
  servers: McpServerConfig[];
}

const CONFIG_LOCATIONS: { appName: string; paths: string[] }[] = [
  {
    appName: 'Claude Desktop',
    paths: [
      path.join(os.homedir(), 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json'),
      path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
      path.join(os.homedir(), '.config', 'claude', 'claude_desktop_config.json'),
    ],
  },
  {
    appName: 'Cursor',
    paths: [
      path.join(os.homedir(), '.cursor', 'mcp.json'),
      path.join(os.homedir(), 'AppData', 'Roaming', 'Cursor', 'mcp.json'),
    ],
  },
  {
    appName: 'VS Code (Copilot)',
    paths: [
      path.join(os.homedir(), '.vscode', 'mcp.json'),
      path.join(os.homedir(), 'AppData', 'Roaming', 'Code', 'User', 'settings.json'),
    ],
  },
  {
    appName: 'Windsurf',
    paths: [
      path.join(os.homedir(), '.codeium', 'windsurf', 'mcp_config.json'),
    ],
  },
  {
    appName: 'Cline',
    paths: [
      path.join(os.homedir(), '.cline', 'mcp_settings.json'),
    ],
  },
];

function parseClaudeConfig(content: string, source: string): McpServerConfig[] {
  try {
    const config = JSON.parse(content);
    const mcpServers = config.mcpServers || {};
    return Object.entries(mcpServers).map(([name, serverConfig]: [string, any]) => ({
      name,
      command: serverConfig.command || '',
      args: serverConfig.args || [],
      env: serverConfig.env || {},
      url: serverConfig.url,
      transport: serverConfig.url ? 'sse' as const : 'stdio' as const,
      source,
    }));
  } catch {
    return [];
  }
}

function parseCursorConfig(content: string, source: string): McpServerConfig[] {
  try {
    const config = JSON.parse(content);
    const mcpServers = config.mcpServers || config.servers || {};
    return Object.entries(mcpServers).map(([name, serverConfig]: [string, any]) => ({
      name,
      command: serverConfig.command || '',
      args: serverConfig.args || [],
      env: serverConfig.env || {},
      url: serverConfig.url,
      transport: serverConfig.url ? 'sse' as const : 'stdio' as const,
      source,
    }));
  } catch {
    return [];
  }
}

function parseVSCodeConfig(content: string, source: string): McpServerConfig[] {
  try {
    const config = JSON.parse(content);
    // VS Code stores MCP servers under "mcp.servers" or "mcpServers"
    const mcpServers = config['mcp']?.servers || config.mcpServers || config.servers || {};
    return Object.entries(mcpServers).map(([name, serverConfig]: [string, any]) => ({
      name,
      command: serverConfig.command || '',
      args: serverConfig.args || [],
      env: serverConfig.env || {},
      url: serverConfig.url,
      transport: serverConfig.url ? 'sse' as const : 'stdio' as const,
      source,
    }));
  } catch {
    return [];
  }
}

export function discoverMcpConfigs(customPath?: string): McpConfigFile[] {
  const results: McpConfigFile[] = [];

  if (customPath) {
    if (fs.existsSync(customPath)) {
      const content = fs.readFileSync(customPath, 'utf-8');
      const servers = parseClaudeConfig(content, customPath);
      if (servers.length > 0) {
        results.push({ path: customPath, appName: 'Custom Config', servers });
      }
    }
    return results;
  }

  // Also check current directory for mcp.json or mcp-config.json
  const localPaths = ['mcp.json', 'mcp-config.json', '.mcp.json'];
  for (const localPath of localPaths) {
    const fullPath = path.resolve(localPath);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf-8');
      const servers = parseClaudeConfig(content, fullPath);
      if (servers.length > 0) {
        results.push({ path: fullPath, appName: 'Local Config', servers });
      }
    }
  }

  for (const location of CONFIG_LOCATIONS) {
    for (const configPath of location.paths) {
      if (fs.existsSync(configPath)) {
        const content = fs.readFileSync(configPath, 'utf-8');
        let servers: McpServerConfig[] = [];

        if (location.appName === 'Claude Desktop') {
          servers = parseClaudeConfig(content, configPath);
        } else if (location.appName === 'Cursor') {
          servers = parseCursorConfig(content, configPath);
        } else {
          servers = parseVSCodeConfig(content, configPath);
        }

        if (servers.length > 0) {
          results.push({
            path: configPath,
            appName: location.appName,
            servers,
          });
        }
      }
    }
  }

  return results;
}

export function getAllServers(configs: McpConfigFile[]): McpServerConfig[] {
  const allServers: McpServerConfig[] = [];
  for (const config of configs) {
    allServers.push(...config.servers);
  }
  return allServers;
}
