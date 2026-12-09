FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY frontend/package*.json ./frontend/
RUN npm --prefix frontend ci --include=dev
COPY frontend ./frontend
RUN npm --prefix frontend run build
FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=5004
WORKDIR /app
COPY backend/package*.json ./backend/
RUN npm --prefix backend ci --omit=dev
COPY backend/src ./backend/src
COPY --from=build /app/frontend/dist ./frontend/dist
USER node
EXPOSE 5004
CMD ["node", "backend/src/index.js"]
