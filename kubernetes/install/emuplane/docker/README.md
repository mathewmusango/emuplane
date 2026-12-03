# Docker

The stack's compose files stay at the repository root, so there is one copy:
`docker-compose.yml` (the all-in-one image), `docker-compose.all.yml` (the role
images) and `docker-compose.socket.yml` (the all-in-one with the Docker socket
mounted, so ECS/EKS/RDS can start sibling containers).

```bash
cp .env.all.example .env.all
docker compose --env-file .env.all -f docker-compose.all.yml up -d

# the all-in-one image, with the socket
docker compose --env-file .env.all -f docker-compose.socket.yml up -d
```

MiniStack on its own is `../ministack/docker/compose.yaml`.
