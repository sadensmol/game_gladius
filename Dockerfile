FROM node:26-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.27.4 AS build
ARG TAG=dev
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
COPY --from=web /src/web/dist ./web/dist
RUN CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -ldflags "-s -w -X main.version=${TAG}" -o /out/game_gladius ./cmd/game_gladius

FROM debian:trixie-slim
ARG UID=1000
RUN useradd --uid ${UID} --create-home --home-dir /home/gladius --shell /usr/sbin/nologin gladius
COPY --from=build /out/game_gladius /usr/local/bin/game_gladius
USER gladius
ENV GLADIUS_HTTP_ADDR=:8080
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/game_gladius"]
CMD ["serve"]
