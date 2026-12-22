FROM node:22-alpine AS client
WORKDIR /app
COPY client/package.json client/package-lock.json client/
RUN npm --prefix client ci
COPY tsconfig.base.json ./
COPY client client
# order.ts and the types are shared with the server.
COPY server server
RUN npm --prefix client run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server server
COPY --from=client /app/client/dist client/dist
USER node
EXPOSE 7630
CMD ["node", "server/index.ts"]
