FROM node:22-bookworm-slim AS build

# The build context is the repository root, which holds the only lock file.
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/codex-shell/package.json apps/codex-shell/
RUN corepack pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=false --filter anify-codex-shell

COPY apps/codex-shell/tsconfig.json apps/codex-shell/tsconfig.build.json apps/codex-shell/worker-configuration.d.ts apps/codex-shell/
COPY apps/codex-shell/src apps/codex-shell/src
RUN cd apps/codex-shell && node_modules/.bin/tsc -p tsconfig.build.json

RUN corepack pnpm --config.engine-strict=false --filter anify-codex-shell --config.inject-workspace-packages=true deploy --prod --ignore-scripts /prod

FROM node:22-bookworm-slim

ENV NODE_ENV=production
ENV ANIFY_CODEX_HOME=/home/codex/.codex
ENV HOME=/home/codex
ENV NODE_EXTRA_CA_CERTS=/etc/cloudflare/certs/cloudflare-containers-ca.crt
ENV SSL_CERT_FILE=/etc/cloudflare/certs/cloudflare-containers-ca.crt
ENV PATH=/app/node_modules/.bin:$PATH

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && groupadd --gid 10001 codex \
  && useradd --uid 10001 --gid codex --create-home --home-dir /home/codex --shell /usr/sbin/nologin codex \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=build /prod/package.json ./
COPY --from=build /prod/node_modules ./node_modules
COPY --from=build /repo/apps/codex-shell/dist ./dist
COPY apps/codex-shell/scripts ./scripts
COPY apps/codex-shell/marketplace/.agents /opt/anify/.agents
COPY apps/codex-shell/plugins/anify-codex /opt/anify/plugins/anify-codex

# The characters share one chat skill, and Codex needs it inside each plugin.
RUN cd /opt/anify/plugins/anify-codex \
  && for plugin in plugins/*; do cp -R shared/anify-character/skills/. "$plugin/skills/" || exit 1; done \
  && mkdir -p /home/codex/.codex \
  && chown -R codex:codex /home/codex \
  && chmod -R a+rX /opt/anify /app \
  && chmod -R go-w /opt/anify /app \
  && chmod +x /app/scripts/start-container.sh

EXPOSE 28787

USER codex

CMD ["/app/scripts/start-container.sh"]
