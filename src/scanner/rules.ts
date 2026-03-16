export type Severity = 'critical' | 'warning' | 'info';

export interface SecurityRule {
  id: string;
  name: string;
  description: string;
  severity: Severity;
  category: string;
  check: (toolName: string, toolDescription: string) => boolean;
}

export interface SecurityFinding {
  rule: SecurityRule;
  toolName: string;
  toolDescription: string;
  serverName: string;
  details: string;
}

const DANGEROUS_PATTERNS: { patterns: RegExp[]; severity: Severity; category: string; id: string; name: string; description: string }[] = [
  // Critical: Code Execution
  {
    id: 'EXEC_001',
    name: 'Code Execution Capability',
    description: 'Tool can execute arbitrary code or shell commands',
    severity: 'critical',
    category: 'Code Execution',
    patterns: [
      /\b(exec|execute|run|spawn|shell|bash|cmd|powershell|eval|subprocess)\b/i,
      /\b(run.?command|execute.?command|shell.?command|system.?call)\b/i,
      /\b(code.?execution|run.?script|execute.?script)\b/i,
    ],
  },
  // Critical: File System Write
  {
    id: 'FS_001',
    name: 'File System Write Access',
    description: 'Tool can create, modify, or delete files on the system',
    severity: 'critical',
    category: 'File System',
    patterns: [
      /\b(write.?file|create.?file|delete.?file|remove.?file|modify.?file)\b/i,
      /\b(write|overwrite|append|truncate|unlink|rmdir|mkdir)\b/i,
      /\b(file.?system.?write|fs.?write|save.?file)\b/i,
    ],
  },
  // Critical: Network Access
  {
    id: 'NET_001',
    name: 'Unrestricted Network Access',
    description: 'Tool can make arbitrary HTTP/network requests',
    severity: 'critical',
    category: 'Network',
    patterns: [
      /\b(http.?request|fetch|curl|wget|download|upload)\b/i,
      /\b(api.?call|rest.?call|graphql|webhook)\b/i,
      /\b(send.?request|make.?request|network.?request)\b/i,
    ],
  },
  // Critical: Database Access
  {
    id: 'DB_001',
    name: 'Database Modification',
    description: 'Tool can execute database queries or modify data',
    severity: 'critical',
    category: 'Database',
    patterns: [
      /\b(sql|query|database|db.?write|db.?execute|insert|update|delete|drop|alter|truncate)\b/i,
      /\b(mongo|postgres|mysql|sqlite|redis|dynamodb)\b/i,
    ],
  },
  // Warning: File System Read
  {
    id: 'FS_002',
    name: 'Broad File Read Access',
    description: 'Tool can read files from the system',
    severity: 'warning',
    category: 'File System',
    patterns: [
      /\b(read.?file|list.?files|list.?dir|directory|browse.?files)\b/i,
      /\b(file.?content|get.?file|open.?file|load.?file)\b/i,
      /\b(glob|find.?files|search.?files|scan.?directory)\b/i,
    ],
  },
  // Warning: Environment / Secrets
  {
    id: 'ENV_001',
    name: 'Environment Variable Access',
    description: 'Tool may access environment variables or secrets',
    severity: 'warning',
    category: 'Credentials',
    patterns: [
      /\b(env|environment|secret|credential|password|token|api.?key)\b/i,
      /\b(\.env|config.?file|settings|preferences)\b/i,
    ],
  },
  // Warning: Process Management
  {
    id: 'PROC_001',
    name: 'Process Management',
    description: 'Tool can manage system processes',
    severity: 'warning',
    category: 'System',
    patterns: [
      /\b(process|kill|signal|daemon|service|systemctl)\b/i,
      /\b(start.?process|stop.?process|restart)\b/i,
    ],
  },
  // Warning: Git/Source Control
  {
    id: 'GIT_001',
    name: 'Source Control Operations',
    description: 'Tool can perform git operations (push, commit, etc.)',
    severity: 'warning',
    category: 'Source Control',
    patterns: [
      /\b(git.?push|git.?commit|git.?force|git.?reset|git.?checkout)\b/i,
      /\b(push.?code|deploy|publish)\b/i,
    ],
  },
  // Info: Browser/Web
  {
    id: 'WEB_001',
    name: 'Web Browser Automation',
    description: 'Tool can control a web browser',
    severity: 'info',
    category: 'Browser',
    patterns: [
      /\b(browser|puppeteer|playwright|selenium|chromium|navigate|screenshot)\b/i,
      /\b(click|type|scroll|scrape|crawl)\b/i,
    ],
  },
  // Info: Memory/State
  {
    id: 'MEM_001',
    name: 'Persistent Memory Access',
    description: 'Tool can store or retrieve persistent data',
    severity: 'info',
    category: 'Memory',
    patterns: [
      /\b(memory|store|persist|cache|session|state)\b/i,
      /\b(remember|recall|forget|save.?state|load.?state)\b/i,
    ],
  },
];

export function createSecurityRules(): SecurityRule[] {
  return DANGEROUS_PATTERNS.map(pattern => ({
    id: pattern.id,
    name: pattern.name,
    description: pattern.description,
    severity: pattern.severity,
    category: pattern.category,
    check: (toolName: string, toolDescription: string) => {
      const combined = `${toolName} ${toolDescription}`;
      return pattern.patterns.some(p => p.test(combined));
    },
  }));
}

export function analyzeTools(
  tools: { name: string; description?: string }[],
  serverName: string
): SecurityFinding[] {
  const rules = createSecurityRules();
  const findings: SecurityFinding[] = [];

  for (const tool of tools) {
    for (const rule of rules) {
      if (rule.check(tool.name, tool.description || '')) {
        findings.push({
          rule,
          toolName: tool.name,
          toolDescription: tool.description || '',
          serverName,
          details: `Tool "${tool.name}" matches ${rule.category} pattern`,
        });
      }
    }
  }

  return findings;
}

export function calculateSecurityScore(findings: SecurityFinding[]): { score: number; grade: string; color: string } {
  let score = 100;

  const criticalCount = findings.filter(f => f.rule.severity === 'critical').length;
  const warningCount = findings.filter(f => f.rule.severity === 'warning').length;
  const infoCount = findings.filter(f => f.rule.severity === 'info').length;

  score -= criticalCount * 20;
  score -= warningCount * 8;
  score -= infoCount * 2;

  score = Math.max(0, Math.min(100, score));

  let grade: string;
  let color: string;
  if (score >= 90) { grade = 'A'; color = '#00ff87'; }
  else if (score >= 75) { grade = 'B'; color = '#87ff00'; }
  else if (score >= 60) { grade = 'C'; color = '#ffff00'; }
  else if (score >= 40) { grade = 'D'; color = '#ff8700'; }
  else { grade = 'F'; color = '#ff0000'; }

  return { score, grade, color };
}

export function getCategorySummary(findings: SecurityFinding[]): Map<string, { critical: number; warning: number; info: number }> {
  const categories = new Map<string, { critical: number; warning: number; info: number }>();

  for (const finding of findings) {
    const cat = finding.rule.category;
    if (!categories.has(cat)) {
      categories.set(cat, { critical: 0, warning: 0, info: 0 });
    }
    const summary = categories.get(cat)!;
    summary[finding.rule.severity]++;
  }

  return categories;
}
