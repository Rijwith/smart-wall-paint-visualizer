# Smart Wall Paint Visualizer

An Angular and HTML Canvas editor with a Node.js, Express and MongoDB backend. Includes a sample room with click-to-paint surfaces, editable manual polygons for uploaded photos, account-based project storage, a role-protected admin dashboard, and an in-app guide.

## Hosted demo

[Open Smart Wall Studio](https://smart-wall-paint-visualizer-64qn.onrender.com/) on Render. The demo uses MongoDB Atlas and Render’s HTTPS subdomain.

## Run locally

Use Node.js 24 and MongoDB 7 or newer. In PowerShell, use `Copy-Item .env.example .env` in place of `cp`.

```sh
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm ci
npm run build
npm start
```

Before starting, put the generated secret in `JWT_SECRET` in `.env`. Set `MONGODB_URI` to a running MongoDB instance. To create the first administrator, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first start. Use a unique email and a password with at least 10 characters. Public registration always creates a regular user. The bootstrap variables can be removed after the admin is created. Open [localhost:3000](http://localhost:3000). Ordinary users register from the sign-in page.

For frontend development, keep `npm start` running on port 3000 in one terminal and use `npm run dev` in another. Open [localhost:4200](http://localhost:4200).

### Run with Docker Compose

Copy and configure `.env` as above, then run `docker compose up --build` and open port 3000. The MongoDB service uses a local Docker volume and an internal network. Compose is for local development. Use a managed authenticated MongoDB cluster for public hosting.

## Cloud deployment

1. Push the project directory to a repository accessible by Render. Import it as a Blueprint using `render.yaml`. Render builds the included multistage Dockerfile and serves Angular and the API on the same domain.
2. Provision an authenticated MongoDB database such as MongoDB Atlas. Create a dedicated database user with read/write access to the configured app database, and configure the database network access for the deployment. Set `MONGODB_URI`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` as private environment values during setup. Render generates the JWT secret.
3. Open the service URL and check `/api/health`. Register a regular user, upload a photo, save and reopen a design, and check the admin metrics. If using a custom domain, add it in the service settings and apply the DNS records requested by the host.
4. Use HTTPS for the public URL, choose a hosting tier that matches your availability goals, and configure database backups and application health monitoring. The in-process rate limiter applies per instance. A shared limiter store is needed for consistent limits across multiple instances.

References: [Render Blueprint reference](https://render.com/docs/blueprint-spec), [Docker on Render](https://render.com/docs/docker), [custom domains](https://render.com/docs/custom-domains).

## Verify

Run `npm run build` for production compilation. With a dedicated test database and a running app, run `npm test` using `STUDIO_TEST_URL` (e.g. http://localhost:3000). The test creates two isolated accounts and checks authorization, image validation, project persistence, and JWT logout. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the test process to also exercise the admin dashboard and catalog. Test accounts and uploads remain in the chosen database.

## Documentation

- [Product requirements](docs/PRD.md)
- [User guide](docs/USER-GUIDE.md)
- [MongoDB collections](docs/DATABASE.md)
- [REST API](docs/API.md)

Sample room photograph served by [Unsplash](https://images.unsplash.com/photo-1600210492486-724fe5c67fb0). The sample is for exploring the editor.
