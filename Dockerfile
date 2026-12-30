FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PORT=8092 \
    BBG_HOST=0.0.0.0 \
    BBG_NO_BROWSER=1

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY start.mjs ./
COPY src ./src
COPY web ./web

RUN mkdir -p /app/du-lieu && chown -R node:node /app

USER node

EXPOSE 8092
CMD ["node", "start.mjs"]
