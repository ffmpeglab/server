FROM node:24-alpine AS builder
WORKDIR /app

# Ensure production runtime defaults
ENV NODE_ENV=production

COPY . .

RUN npm i -g @nestjs/cli

RUN yarn && yarn build

FROM ffmpeglab/ffmpeg-dnn:9.0.2-tf

WORKDIR /app

COPY --from=builder /app/ /app/

RUN mkdir /tmp/ffmpeglab

# Declare data volume for clarity and persistence
VOLUME ["/tmp/ffmpeglab"]

RUN apt-get update && apt-get install -y bubblewrap git unzip curl

RUN ./installnode.sh

RUN curl -fsSL https://deno.land/install.sh | sh

# Start the application
ENTRYPOINT ["./entrypoint.sh"]