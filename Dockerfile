FROM node:24-alpine

WORKDIR /app

# Install backend dependencies
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# Install & build frontend
COPY client/package*.json ./client/
RUN npm --prefix client ci || npm --prefix client install

COPY . .
RUN npm --prefix client run build

# Persistent/writable SQLite directory
ENV NODE_ENV=production
ENV PORT=7860
ENV DATA_DIR=/data
RUN mkdir -p /data && chmod 777 /data

EXPOSE 7860

CMD ["node", "server/index.js"]
