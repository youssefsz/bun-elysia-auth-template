FROM oven/bun:1-slim

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .

ENV NODE_ENV=production
EXPOSE 3000
STOPSIGNAL SIGTERM

CMD ["bun", "run", "src/index.ts"]
