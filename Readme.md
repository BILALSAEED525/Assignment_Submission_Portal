# Assignment Submission Portal

[![CI](https://github.com/BILALSAEED525/Assignment_Submission_Portal/actions/workflows/ci.yml/badge.svg)](https://github.com/BILALSAEED525/Assignment_Submission_Portal/actions/workflows/ci.yml)

A containerised web portal where students submit their assignment details (name, registration number, assignment title, and submission URL). Submissions persist across container restarts and upgrades in a Docker named volume, and a Jenkins CI/CD pipeline builds, tests inside containers, pushes SHA-tagged images to Docker Hub, deploys with Docker Compose, and verifies container and HTTP health.

## Features

- Submission form with four fields: name, registration number, assignment title, and submission URL
- Backend validation (`validate.js`): all fields are required, and the URL must be a valid `http://` or `https://` link
- Persistent JSON storage inside a single configurable data directory (`DATA_DIR`, defaulting to `./data`, storing `submissions.json`)
- Configurable host and port (`HOST` defaults to `0.0.0.0`, `PORT` defaults to `3000`)
- Health check endpoint (`GET /health` → `200 { "status": "ok" }`)
- Automated tests (`tests/portal.test.js` using Jest + Supertest) isolated in `os.tmpdir()` so tests never touch real portal data
- Containerised with `Dockerfile` + `compose.yaml` and automated by Jenkins (`Jenkinsfile`)

## Project structure

```
.
├── .github/workflows/ci.yml   # Midterm GitHub Actions workflow (retained)
├── public/                    # Frontend (HTML, CSS, JS, GitHub Pages demo adapter)
├── tests/
│   └── portal.test.js         # Automated test cases (isolated via DATA_DIR in os.tmpdir)
├── app.js                     # Express app, API routes, and /health endpoint
├── server.js                  # Starts the portal on HOST:PORT (0.0.0.0:3000)
├── validate.js                # Shared validation rules
├── storage.js                 # Reads and writes submissions.json inside DATA_DIR
├── Dockerfile                 # Node 22 Alpine container image + HEALTHCHECK
├── .dockerignore              # Excludes node_modules, .git, local data, and reports
├── compose.yaml               # Portal service (named volume) + isolated test service
├── Jenkinsfile                # Declarative Jenkins CI/CD pipeline
├── make-report.js             # Midterm report builder (retained)
├── receiver.js                # Midterm local report receiver (retained)
└── package.json
```

## Prerequisites

- [Docker](https://www.docker.com/) (Docker Engine + Docker Compose v2+)
- [Jenkins](https://www.jenkins.io/) (with Git, Pipeline, JUnit, and Credentials Binding plugins)
- [Node.js](https://nodejs.org/) 22+ (only needed if running outside containers)

---

## Method 1: Dockerfile (`docker build` & `docker run`)

### Build the image

```bash
docker build -t assignment-submission-portal:local .
```

### Start the portal with a named volume

```bash
docker run -d --name assignment-portal -p 3000:3000 -v portal_data:/app/data assignment-submission-portal:local
```

Open `http://localhost:3000` in your browser.

### Run the automated tests inside a container

```bash
docker run --rm assignment-submission-portal:local npm test
```

### Verify persistence across container removal

1. Save a submission via the UI (`http://localhost:3000`) or API:
   ```bash
   curl -X POST http://localhost:3000/api/submissions \
     -H "Content-Type: application/json" \
     -d '{"name":"Ali Khan","regNo":"FA23-BSE-001","title":"Lab Final","url":"https://github.com/BILALSAEED525/Assignment_Submission_Portal"}'
   ```
2. Remove the running container and start a new container attached to the same `portal_data` volume:
   ```bash
   docker rm -f assignment-portal
   docker run -d --name assignment-portal -p 3000:3000 -v portal_data:/app/data assignment-submission-portal:local
   ```
3. Check `http://localhost:3000` or `curl http://localhost:3000/api/submissions` — the saved submission is still listed.

---

## Method 2: Docker Compose (`compose.yaml`)

### Start the portal (builds and runs with named volume `portal_data`)

```bash
docker compose up -d --build
```

### Run the automated tests via the Compose test service

```bash
docker compose run --rm test
```

### Verify persistence acrosss `down` and `up -d`

```bash
docker compose down
docker compose up -d
curl http://localhost:3000/api/submissions
```

Saved submissions remain intact because `docker compose down` stops and removes containers and networks while preserving named volumes.

> **What does `docker compose down -v` do?**
> Adding the `-v` (`--volumes`) flag removes the named volume `portal_data` declared in `compose.yaml` in addition to the containers and networks, **permanently deleting all saved submissions**.

### Inspect the named volume

```bash
docker volume ls
docker volume inspect portal_data
```

---

## Comparison of Both Methods

| Requirement | Dockerfile method | Compose method |
|---|---|---|
| **Build the image** | `docker build -t assignment-submission-portal:local .` | `build:` entry of the `portal` service in `compose.yaml` |
| **Start the portal** | `docker run -d -p 3000:3000 -v portal_data:/app/data ...` | `docker compose up -d` |
| **Persist submissions** | Named volume mounted with `-v portal_data:/app/data` | Named volume `portal_data` declared under `volumes:` |
| **Run the tests** | `docker run --rm assignment-submission-portal:local npm test` | `docker compose run --rm test` |

---

## Local Run Without Docker (Optional)

```bash
npm ci
npm start        # runs on http://0.0.0.0:3000 (configurable via PORT and DATA_DIR)
npm test         # runs 4 Jest + Supertest cases in a temp directory
```

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Port the Express server listens on |
| `HOST` | `0.0.0.0` | Network interface to bind to |
| `DATA_DIR` | `./data` | Directory where `submissions.json` is stored |

---

## Jenkins CI/CD Pipeline (`Jenkinsfile`)

The Jenkins Pipeline job (`Pipeline script from SCM`) checks GitHub automatically via **Poll SCM** (`* * * * *`) and executes the following stages in order:

1. **Verify Docker** — prints `docker version` and `docker compose version`
2. **Build** — builds the image from `Dockerfile` and tags it with the Jenkins build number and commit SHA
3. **Test with Docker** — runs Jest inside a temporary container created from the built image and extracts a JUnit report
4. **Test with Compose** — runs the same tests via `docker compose run --no-deps test` and extracts a JUnit report
5. **Push to Docker Hub** *(Bonus 1)* — logs in using Jenkins credential `dockerhub-creds` (`usernamePassword`) without exposing secrets in `Jenkinsfile` or console logs, and pushes the commit-SHA-tagged image to Docker Hub:
   - Docker Hub Repository: `https://hub.docker.com/r/bilalsaeed5439/assignment-submission-portal`
   - Image reference: `bilalsaeed5439/assignment-submission-portal:<commit-sha>`
6. **Deploy** — updates the `portal` service via `docker compose up -d --no-build`, keeping the `portal_data` named volume attached (skipped automatically if any test stage fails)
7. **Verify Health** *(Bonus 2)* — waits until `assignment-portal` reports Docker health status `healthy` and answers HTTP `200` on `/health` and `/api/submissions` (fails the build otherwise)

After every run (passing or failing), the `post { always }` block removes temporary test containers and publishes JUnit test results.

### Jenkins Credentials & Trigger Setup

- **SCM Trigger:** Poll SCM (`* * * * *`) checks `origin/main` every minute and triggers a build automatically on new commits (no public tunnel required).
- **Credentials Store:** Docker Hub authentication uses Jenkins credential ID `dockerhub-creds` (`Username with password`) bound securely via `withCredentials`.

## Author

M. Bilal Saeed, CSC418 DevOps, Lab Final
