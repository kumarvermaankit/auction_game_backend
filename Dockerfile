FROM node:20-alpine

WORKDIR /app

# Install NestJS CLI globally
RUN npm install -g @nestjs/cli

# Copy package files and install dependencies
COPY package.json package-lock.json ./
RUN npm install --production

# Copy source code
COPY src ./src
COPY dist ./dist

# Expose the port
EXPOSE 5003

# Start the application
CMD ["node", "dist/main.js"]
