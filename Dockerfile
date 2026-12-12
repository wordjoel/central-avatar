# Central ON Avatar — API + interface de produção (uma porta)
# Fase 2: infraestrutura mínima. Motores de IA (Fase 3) entram como serviços
# separados atrás do contrato `remote` (AVATAR_RENDERER_URL).
FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && npm run verify-assets

ENV NODE_ENV=production \
    PORT=3001 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data \
    AVATAR_RENDERER=client-warp

EXPOSE 3001

HEALTHCHECK --interval=10s --timeout=3s --retries=6 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["npx", "tsx", "server/src/index.ts"]
