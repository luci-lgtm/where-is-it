# Dependencies live inside the images, never in the project folder.
FROM node:26-slim AS deps
WORKDIR /w
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY server/package.json server/
RUN npm ci --ignore-scripts

FROM deps AS dev
COPY . .

FROM mcr.microsoft.com/playwright:v1.66.1-noble AS e2e
WORKDIR /w
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY server/package.json server/
RUN npm ci --ignore-scripts
COPY . .

FROM node:26-slim AS server
WORKDIR /w
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY server/package.json server/
RUN npm ci --ignore-scripts --omit=dev --workspace=server --include-workspace-root && npm cache clean --force
COPY server/src server/src
COPY server/migrations server/migrations
COPY shared shared
RUN mkdir /data && chown node:node /data
USER node
CMD ["node", "server/src/main.ts"]
