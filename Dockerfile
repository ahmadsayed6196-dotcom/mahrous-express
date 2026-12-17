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

# Persistent SQLite directory (mount volume to /data in cloud)
ENV NODE_ENV=production
ENV PORT=4000
ENV DATA_DIR=/data
RUN mkdir -p /data

EXPOSE 4000

CMD ["node", "server/index.js"]
