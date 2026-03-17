// MCP Overseer Dashboard — Frontend
(function () {
  'use strict';

  const API_BASE = '';
  let ws = null;
  let scanData = null;

  // ========================
  // Data Fetching
  // ========================
  async function fetchScanData() {
    try {
      const res = await fetch(`${API_BASE}/api/scan`);
      scanData = await res.json();
      renderDashboard(scanData);
    } catch (err) {
      console.error('Failed to fetch scan data:', err);
      renderDemoData();
    }
  }

  async function rescan() {
    const btn = document.getElementById('rescanBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-icon">⏳</span> Scanning...';

    try {
      await fetch(`${API_BASE}/api/rescan`, { method: 'POST' });
      await fetchScanData();
    } catch (err) {
      console.error('Re-scan failed:', err);
    }

    btn.disabled = false;
    btn.innerHTML = '<span class="btn-icon">🔄</span> Re-scan';
  }

  // ========================
  // WebSocket
  // ========================
  function initWebSocket() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${protocol}//${location.host}`);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'initial' || msg.type === 'scan_update') {
          if (msg.data?.results) {
            renderDashboard({ results: msg.data.results, configs: msg.data.configs || [] });
          }
        }
      } catch (err) {
        console.error('WebSocket message error:', err);
      }
    };

    ws.onclose = () => {
      document.querySelector('.status-dot').style.background = '#ff4757';
      document.querySelector('.status-text').textContent = 'Disconnected';
      setTimeout(initWebSocket, 3000);
    };
  }

  // ========================
  // Rendering
  // ========================
  function calculateScore(findings) {
    let score = 100;
    const critical = findings.filter(f => f.severity === 'critical').length;
    const warning = findings.filter(f => f.severity === 'warning').length;
    const info = findings.filter(f => f.severity === 'info').length;
    score -= critical * 20;
    score -= warning * 8;
    score -= info * 2;
    return Math.max(0, Math.min(100, score));
  }

  function getGrade(score) {
    if (score >= 90) return { grade: 'A', color: '#00ff87' };
    if (score >= 75) return { grade: 'B', color: '#87ff00' };
    if (score >= 60) return { grade: 'C', color: '#ffc048' };
    if (score >= 40) return { grade: 'D', color: '#ff8c42' };
    return { grade: 'F', color: '#ff4757' };
  }

  function renderDashboard(data) {
    const results = data.results || [];
    if (results.length === 0) {
      renderDemoData();
      return;
    }

    // Aggregate findings
    const allFindings = [];
    let totalTools = 0;
    let totalResources = 0;

    results.forEach(r => {
      totalTools += r.toolCount || 0;
      totalResources += r.resourceCount || 0;
      (r.findings || []).forEach(f => {
        allFindings.push({ ...f, serverName: r.name });
      });
    });

    const criticals = allFindings.filter(f => f.severity === 'critical');
    const warnings = allFindings.filter(f => f.severity === 'warning');
    const infos = allFindings.filter(f => f.severity === 'info');

    const score = calculateScore(allFindings);
    const { grade, color } = getGrade(score);

    // Overview cards
    const gradeEl = document.getElementById('overallGrade');
    gradeEl.textContent = grade;
    gradeEl.style.color = color;

    document.getElementById('scoreFill').style.width = score + '%';
    document.getElementById('scoreFill').style.background =
      `linear-gradient(90deg, ${color}, ${color}88)`;
    document.getElementById('scoreText').textContent = score + '/100';

    document.getElementById('serverCount').textContent = results.length;
    document.getElementById('configCount').textContent =
      (data.configs?.length || 0) + ' config' + ((data.configs?.length || 0) !== 1 ? 's' : '');

    document.getElementById('toolCount').textContent = totalTools;
    document.getElementById('resourceCount').textContent = totalResources + ' resources';

    document.getElementById('criticalCount').textContent = criticals.length;
    document.getElementById('warningCount').textContent = warnings.length;
    document.getElementById('infoCount').textContent = infos.length;

    // Server cards
    const grid = document.getElementById('serversGrid');
    grid.innerHTML = '';

    results.forEach((server, i) => {
      const serverFindings = server.findings || [];
      const serverScore = calculateScore(serverFindings);
      const serverGrade = getGrade(serverScore);

      const card = document.createElement('div');
      card.className = 'server-card';
      card.style.animationDelay = `${i * 0.1}s`;

      let findingsHTML = '';
      if (serverFindings.length === 0) {
        findingsHTML = '<div class="server-clean">✅ No security issues detected</div>';
      } else {
        findingsHTML = serverFindings.map(f => `
          <div class="server-finding ${f.severity}">
            <span class="server-finding-icon">${
              f.severity === 'critical' ? '🔴' :
              f.severity === 'warning' ? '🟡' : '🔵'
            }</span>
            <div class="server-finding-text">
              <span class="server-finding-rule">[${f.ruleId}] ${f.ruleName}</span>
              <span class="server-finding-desc">${f.description || ''} — Tool: ${f.toolName}</span>
            </div>
          </div>
        `).join('');
      }

      card.innerHTML = `
        <div class="server-card-header">
          <span class="server-name">🖥️ ${server.name}</span>
          <div class="server-grade" style="color: ${serverGrade.color}; border-color: ${serverGrade.color}33;">
            ${serverGrade.grade}
          </div>
        </div>
        <div class="server-meta">
          <span class="server-meta-item">⚡ ${server.toolCount || 0} tools</span>
          <span class="server-meta-item">📦 ${server.resourceCount || 0} resources</span>
          <span class="server-meta-item">🔗 ${server.transport || 'stdio'}</span>
        </div>
        <div class="server-findings">${findingsHTML}</div>
      `;

      grid.appendChild(card);
    });

    // Findings table
    if (allFindings.length > 0) {
      document.getElementById('findingsSection').style.display = 'block';
      const tbody = document.getElementById('findingsBody');
      tbody.innerHTML = allFindings.map(f => `
        <tr>
          <td><span class="severity-tag ${f.severity}">${
            f.severity === 'critical' ? '🔴' :
            f.severity === 'warning' ? '🟡' : '🔵'
          } ${f.severity}</span></td>
          <td style="font-family: var(--font-mono); font-size: 12px;">${f.ruleId} — ${f.ruleName}</td>
          <td>${f.serverName}</td>
          <td style="font-family: var(--font-mono); color: var(--accent-blue);">${f.toolName}</td>
          <td style="color: var(--text-secondary);">${f.description || ''}</td>
        </tr>
      `).join('');
    }

    // Tool inventory
    const allTools = [];
    results.forEach(r => {
      (r.tools || []).forEach(t => {
        allTools.push({ ...t, serverName: r.name });
      });
    });

    if (allTools.length > 0) {
      document.getElementById('toolsSection').style.display = 'block';
      const toolsGrid = document.getElementById('toolsGrid');
      toolsGrid.innerHTML = allTools.map(t => {
        const isRisky = /exec|write|delete|shell|eval|run/i.test(t.name + ' ' + (t.description || ''));
        const isCaution = /read|list|get|search|browse/i.test(t.name);

        return `
          <div class="tool-card">
            <div class="tool-name">${t.name}</div>
            <div class="tool-server">from ${t.serverName}</div>
            <div class="tool-desc">${t.description || 'No description'}</div>
            <div class="tool-tags">
              ${isRisky ? '<span class="tool-tag risky">⚠️ Risky</span>' : ''}
              ${!isRisky && isCaution ? '<span class="tool-tag caution">👁 Read Access</span>' : ''}
              ${!isRisky && !isCaution ? '<span class="tool-tag safe">✅ Safe</span>' : ''}
            </div>
          </div>
        `;
      }).join('');
    }
  }

  function renderDemoData() {
    // Show compelling demo data when no real servers are found
    const demoData = {
      configs: [
        { path: '~/.config/claude/config.json', appName: 'Claude Desktop', serverCount: 3 }
      ],
      results: [
        {
          name: 'filesystem',
          source: 'Claude Desktop',
          transport: 'stdio',
          command: 'npx @modelcontextprotocol/server-filesystem /home/user',
          toolCount: 8,
          resourceCount: 0,
          tools: [
            { name: 'read_file', description: 'Read the complete contents of a file' },
            { name: 'write_file', description: 'Create or overwrite a file with new content' },
            { name: 'edit_file', description: 'Make line-based edits to a file' },
            { name: 'list_directory', description: 'List files and directories' },
            { name: 'create_directory', description: 'Create a new directory' },
            { name: 'move_file', description: 'Move or rename files' },
            { name: 'search_files', description: 'Search for files matching a pattern' },
            { name: 'get_file_info', description: 'Get detailed file information' },
          ],
          findings: [
            { ruleId: 'FS_001', ruleName: 'File System Write Access', severity: 'critical', category: 'File System', description: 'Can create, modify, or delete files', toolName: 'write_file' },
            { ruleId: 'FS_001', ruleName: 'File System Write Access', severity: 'critical', category: 'File System', description: 'Can create, modify, or delete files', toolName: 'edit_file' },
            { ruleId: 'FS_002', ruleName: 'Broad File Read Access', severity: 'warning', category: 'File System', description: 'Can read files from the system', toolName: 'read_file' },
            { ruleId: 'FS_002', ruleName: 'Broad File Read Access', severity: 'warning', category: 'File System', description: 'Can read files from the system', toolName: 'search_files' },
          ],
          scanDuration: 245,
        },
        {
          name: 'github',
          source: 'Claude Desktop',
          transport: 'stdio',
          command: 'npx @modelcontextprotocol/server-github',
          toolCount: 4,
          resourceCount: 0,
          tools: [
            { name: 'create_issue', description: 'Create a new GitHub issue' },
            { name: 'push_files', description: 'Push files to a repository branch' },
            { name: 'create_pull_request', description: 'Create a new pull request' },
            { name: 'search_repositories', description: 'Search for repositories' },
          ],
          findings: [
            { ruleId: 'GIT_001', ruleName: 'Source Control Operations', severity: 'warning', category: 'Source Control', description: 'Can perform git push operations', toolName: 'push_files' },
          ],
          scanDuration: 189,
        },
        {
          name: 'fetch',
          source: 'Claude Desktop',
          transport: 'stdio',
          command: 'npx @modelcontextprotocol/server-fetch',
          toolCount: 1,
          resourceCount: 0,
          tools: [
            { name: 'fetch', description: 'Make HTTP requests to external URLs' },
          ],
          findings: [
            { ruleId: 'NET_001', ruleName: 'Unrestricted Network Access', severity: 'critical', category: 'Network', description: 'Can make arbitrary HTTP requests', toolName: 'fetch' },
          ],
          scanDuration: 120,
        },
      ],
    };

    renderDashboard(demoData);

    // Show demo banner
    const banner = document.createElement('div');
    banner.style.cssText = `
      position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
      background: rgba(124, 92, 255, 0.15); border: 1px solid rgba(124, 92, 255, 0.3);
      padding: 12px 24px; border-radius: 12px; font-size: 13px; color: #b8a9ff;
      backdrop-filter: blur(10px); z-index: 200; text-align: center;
    `;
    banner.textContent = '📋 Showing demo data — configure MCP servers to see your real security report';
    document.body.appendChild(banner);
  }

  // ========================
  // Init
  // ========================
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('rescanBtn').addEventListener('click', rescan);
    fetchScanData();
    initWebSocket();
  });
})();
