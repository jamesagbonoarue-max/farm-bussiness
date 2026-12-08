# Deployment

## Backend on Render

1. Push the repository to GitHub and create a Render Blueprint from it. Render reads the root `render.yaml` and deploys the service from `backend`.
2. Provide the prompted environment variables in Render. `MONGO_DB` must be a MongoDB connection string, `JSON_WEB_TOKEN` must be a private signing secret, and the Cloudinary/Brevo/email variables must be valid credentials for those integrations.
3. `CORS_ORIGINS` is configured for `https://farm-bussiness.vercel.app` in the Blueprint. If you use another production domain or Vercel preview URLs, add each exact origin (without a trailing slash), comma-separated, then redeploy the API.

Render supplies `PORT` automatically. The API starts listening before connecting to MongoDB and retries failed database connections. Render checks `/ready`, which returns a successful response only after MongoDB is connected; `/health` reports whether the API process is responding.

## Frontend on Vercel

1. Import the same GitHub repository into Vercel and set **Root Directory** to `frontend`.
2. Use the Vite defaults: build command `npm run build` and output directory `dist`. `frontend/vercel.json` routes SPA paths such as `/account` and `/admin` to the app entry point.
3. Set the Vercel environment variable `VITE_API_URL` to the Render API URL with `/api` appended, for example `https://your-api.onrender.com/api`, then deploy or redeploy.

`VITE_API_URL` is included in the public frontend bundle; do not put secrets in frontend environment variables. Keep backend credentials only in Render's environment settings. The local backend variable template is in `backend/.env.example`.
