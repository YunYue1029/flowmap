# flowmap

Flowcharts of your project's features, drawn by your coding agent and linked to
where the code is. Click a step to see what it does and which function does it; paste its
reference into the chat, and the agent knows exactly which step you mean.

## Run it

Requires Docker.

```bash
docker compose up -d --build
```

Open <http://localhost:7630>. It answers only on this machine, and it never reads
your projects: it knows them by name, and their files by relative path.

Connect Claude Code, once for all projects:

```bash
claude mcp add --transport http --scope user flowmap http://localhost:7630/mcp
```

## Use it

In any project, wherever it is, ask your agent:

> Map the CVE lookup in z/cve in flowmap.

The flow appears in the browser. Click a step, copy its reference, and ask:

> Why does Digital_Employee/cve-lookup/check-cache run before the query?

Flows are saved in `data/flows/<project>/`, which git ignores. Back that folder up.

## Develop it

Requires Node.js 22.18+. Stop the container first; both use port 7630.

```bash
npm run install:all
npm run dev          # server on :7630, page on :7631
npm test
npm run typecheck
```

## More

- [server/model.ts](server/model.ts): the shape of a flow file
- [server/instructions.ts](server/instructions.ts): what agents are told about drawing flows
