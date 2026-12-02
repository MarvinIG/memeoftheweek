FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY nuxt.config.ts tsconfig.json ./
RUN npm install --global npm@11.21.3 && npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/.data
RUN mkdir -p /app/.data && chown node:node /app/.data
COPY --from=build --chown=node:node /app/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
