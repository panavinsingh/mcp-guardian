# Contributing to MCP Overseer

First off, thank you for considering contributing to MCP Overseer! 🎉

## How to Contribute

### Reporting Bugs

1. Check if the bug has already been reported in [Issues](https://github.com/panavinsingh/mcp-overseer/issues)
2. If not, create a new issue with:
   - Steps to reproduce
   - Expected behavior
   - Actual behavior
   - Your environment (Node.js version, OS, MCP client)

### Suggesting Features

Open a new issue with the `enhancement` label. Describe:
- What problem it solves
- Why it's useful to others
- Any implementation ideas

### Pull Requests

1. Fork the repo
2. Create your feature branch: `git checkout -b feature/amazing-feature`
3. Commit your changes: `git commit -m 'Add amazing feature'`
4. Push to the branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

### Development Setup

```bash
git clone https://github.com/panavinsingh/mcp-overseer.git
cd mcp-overseer
npm install
npm run dev scan     # Run scanner in dev mode
npm run dev dashboard  # Run dashboard in dev mode
npm run build        # Build for production
```

### Adding Security Rules

New security rules go in `src/scanner/rules.ts`. Each rule needs:
- A unique ID (e.g., `CUSTOM_001`)
- A name, description, and severity level
- Regex patterns to match against tool names and descriptions

### Adding MCP Client Support

To add auto-discovery for a new MCP client, edit `src/scanner/config-reader.ts` and add the config file paths for the new client.

## Code Style

- TypeScript with strict mode
- ESM imports/exports
- Meaningful variable and function names
- Comments for non-obvious logic

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
